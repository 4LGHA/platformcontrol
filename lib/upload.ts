import multer from 'multer'
import sharp from 'sharp'
import path from 'path'
import fs from 'fs/promises'
import { NextRequest } from 'next/server'

// File upload configuration
export const uploadConfig = {
  maxFileSize: 10 * 1024 * 1024, // 10MB
  allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  allowedDocumentTypes: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  ],
  imageQuality: 85,
  thumbnailSize: { width: 300, height: 300 },
  mediumSize: { width: 800, height: 600 },
  largeSize: { width: 1200, height: 900 },
}

// Upload directories
export const uploadPaths = {
  products: 'public/uploads/products',
  documents: 'public/uploads/documents',
  avatars: 'public/uploads/avatars',
  temp: 'public/uploads/temp',
}

// Ensure upload directories exist
export async function ensureUploadDirectories() {
  for (const dir of Object.values(uploadPaths)) {
    try {
      await fs.access(dir)
    } catch {
      await fs.mkdir(dir, { recursive: true })
    }
  }
}

// File validation
export function validateFile(file: File, type: 'image' | 'document'): { valid: boolean; error?: string } {
  // Check file size
  if (file.size > uploadConfig.maxFileSize) {
    return {
      valid: false,
      error: `File size exceeds ${uploadConfig.maxFileSize / (1024 * 1024)}MB limit`,
    }
  }

  // Check file type
  const allowedTypes = type === 'image' 
    ? uploadConfig.allowedImageTypes 
    : uploadConfig.allowedDocumentTypes

  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: `File type ${file.type} is not allowed`,
    }
  }

  return { valid: true }
}

// Generate unique filename
export function generateFileName(originalName: string, prefix?: string): string {
  const timestamp = Date.now()
  const random = Math.random().toString(36).substring(2, 8)
  const ext = path.extname(originalName)
  const baseName = path.basename(originalName, ext)
    .replace(/[^a-zA-Z0-9]/g, '-')
    .toLowerCase()
    .substring(0, 20)

  return `${prefix ? prefix + '-' : ''}${baseName}-${timestamp}-${random}${ext}`
}

// Process and save image with multiple sizes
export async function processAndSaveImage(
  file: File,
  uploadDir: string,
  filename: string
): Promise<{
  original: string
  thumbnail: string
  medium: string
  large: string
}> {
  await ensureUploadDirectories()

  const buffer = Buffer.from(await file.arrayBuffer())
  const baseName = path.parse(filename).name
  const ext = '.webp' // Convert all images to WebP for better compression

  const paths = {
    original: path.join(uploadDir, `${baseName}-original${ext}`),
    thumbnail: path.join(uploadDir, `${baseName}-thumb${ext}`),
    medium: path.join(uploadDir, `${baseName}-medium${ext}`),
    large: path.join(uploadDir, `${baseName}-large${ext}`),
  }

  // Process original image
  await sharp(buffer)
    .webp({ quality: uploadConfig.imageQuality })
    .toFile(paths.original)

  // Generate thumbnail
  await sharp(buffer)
    .resize(uploadConfig.thumbnailSize.width, uploadConfig.thumbnailSize.height, {
      fit: 'cover',
      position: 'center',
    })
    .webp({ quality: uploadConfig.imageQuality })
    .toFile(paths.thumbnail)

  // Generate medium size
  await sharp(buffer)
    .resize(uploadConfig.mediumSize.width, uploadConfig.mediumSize.height, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: uploadConfig.imageQuality })
    .toFile(paths.medium)

  // Generate large size
  await sharp(buffer)
    .resize(uploadConfig.largeSize.width, uploadConfig.largeSize.height, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: uploadConfig.imageQuality })
    .toFile(paths.large)

  // Return public URLs
  return {
    original: paths.original.replace('public', ''),
    thumbnail: paths.thumbnail.replace('public', ''),
    medium: paths.medium.replace('public', ''),
    large: paths.large.replace('public', ''),
  }
}

// Save document file
export async function saveDocument(
  file: File,
  uploadDir: string,
  filename: string
): Promise<string> {
  await ensureUploadDirectories()

  const buffer = Buffer.from(await file.arrayBuffer())
  const filePath = path.join(uploadDir, filename)

  await fs.writeFile(filePath, buffer)

  // Return public URL
  return filePath.replace('public', '')
}

// Delete file(s)
export async function deleteFile(filePath: string): Promise<void> {
  try {
    const fullPath = path.join('public', filePath)
    await fs.unlink(fullPath)
  } catch (error) {
    console.error('Error deleting file:', error)
  }
}

// Delete multiple image sizes
export async function deleteImageFiles(basePath: string): Promise<void> {
  const baseName = path.parse(basePath).name.replace(/-original$|-thumb$|-medium$|-large$/, '')
  const dir = path.dirname(basePath)
  
  const variants = ['original', 'thumb', 'medium', 'large']
  
  for (const variant of variants) {
    try {
      const filePath = path.join('public', dir, `${baseName}-${variant}.webp`)
      await fs.unlink(filePath)
    } catch (error) {
      // Ignore errors for missing files
    }
  }
}

// Parse multipart form data from NextRequest
export async function parseFormData(request: NextRequest): Promise<{
  fields: Record<string, string>
  files: Record<string, File[]>
}> {
  const formData = await request.formData()
  const fields: Record<string, string> = {}
  const files: Record<string, File[]> = {}

  for (const [key, value] of formData.entries()) {
    if (value instanceof File) {
      if (!files[key]) {
        files[key] = []
      }
      files[key].push(value)
    } else {
      fields[key] = value as string
    }
  }

  return { fields, files }
}

// Get file metadata
export async function getFileMetadata(filePath: string): Promise<{
  size: number
  mimeType: string
  dimensions?: { width: number; height: number }
}> {
  const fullPath = path.join('public', filePath)
  const stats = await fs.stat(fullPath)
  
  const metadata: any = {
    size: stats.size,
    mimeType: 'application/octet-stream', // Default
  }

  // Try to get image dimensions and mime type
  try {
    const imageInfo = await sharp(fullPath).metadata()
    metadata.mimeType = `image/${imageInfo.format}`
    if (imageInfo.width && imageInfo.height) {
      metadata.dimensions = {
        width: imageInfo.width,
        height: imageInfo.height,
      }
    }
  } catch {
    // Not an image or sharp can't process it
    // Try to determine mime type from extension
    const ext = path.extname(filePath).toLowerCase()
    const mimeTypes: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.txt': 'text/plain',
    }
    metadata.mimeType = mimeTypes[ext] || 'application/octet-stream'
  }

  return metadata
}