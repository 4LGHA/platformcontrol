import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-config'
import { prisma } from '@/lib/database'
import {
  parseFormData,
  validateFile,
  generateFileName,
  saveDocument,
  uploadPaths,
  getFileMetadata,
} from '@/lib/upload'
import { z } from 'zod'

const uploadDocumentSchema = z.object({
  type: z.enum(['contract', 'invoice', 'receipt', 'certificate', 'manual', 'general']).default('general'),
  entityId: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
})

// POST /api/upload/documents - Upload documents
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { fields, files } = await parseFormData(request)
    
    // Validate fields
    const validatedFields = uploadDocumentSchema.parse(fields)
    
    // Check if files were uploaded
    if (!files.documents || files.documents.length === 0) {
      return NextResponse.json(
        { error: 'No documents provided' },
        { status: 400 }
      )
    }

    // Limit number of files
    if (files.documents.length > 5) {
      return NextResponse.json(
        { error: 'Maximum 5 documents allowed per upload' },
        { status: 400 }
      )
    }

    const uploadedDocuments = []
    const errors = []

    for (let i = 0; i < files.documents.length; i++) {
      const file = files.documents[i]
      
      try {
        // Validate file
        const validation = validateFile(file, 'document')
        if (!validation.valid) {
          errors.push({
            file: file.name,
            error: validation.error,
          })
          continue
        }

        // Generate filename
        const filename = generateFileName(file.name, validatedFields.type)
        
        // Save document
        const documentPath = await saveDocument(file, uploadPaths.documents, filename)

        // Get file metadata
        const metadata = await getFileMetadata(documentPath)

        // Save to database
        const uploadRecord = await prisma.upload.create({
          data: {
            filename: filename,
            originalName: file.name,
            mimeType: metadata.mimeType,
            size: metadata.size,
            path: documentPath,
            uploadedById: session.user.id,
            type: validatedFields.type.toUpperCase(),
            entityId: validatedFields.entityId,
            alt: validatedFields.title,
            caption: validatedFields.description,
          },
        })

        uploadedDocuments.push({
          id: uploadRecord.id,
          filename: uploadRecord.filename,
          originalName: uploadRecord.originalName,
          size: uploadRecord.size,
          mimeType: uploadRecord.mimeType,
          type: uploadRecord.type,
          path: documentPath,
          title: uploadRecord.alt,
          description: uploadRecord.caption,
          createdAt: uploadRecord.createdAt,
        })
      } catch (error) {
        console.error(`Error processing file ${file.name}:`, error)
        errors.push({
          file: file.name,
          error: 'Failed to process document',
        })
      }
    }

    // Return results
    const response: any = {
      success: true,
      message: `${uploadedDocuments.length} document(s) uploaded successfully`,
      data: {
        documents: uploadedDocuments,
        count: uploadedDocuments.length,
      },
    }

    if (errors.length > 0) {
      response.errors = errors
      response.message += `, ${errors.length} failed`
    }

    return NextResponse.json(response, { status: 201 })
  } catch (error) {
    console.error('Error uploading documents:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid upload parameters', details: error.errors },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to upload documents' },
      { status: 500 }
    )
  }
}

// GET /api/upload/documents - Get uploaded documents
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type')
    const entityId = searchParams.get('entityId')
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100)
    const skip = (page - 1) * limit

    // Build where clause
    const where: any = {
      uploadedById: session.user.id,
      mimeType: {
        not: {
          startsWith: 'image/',
        },
      },
    }

    if (type) {
      where.type = type.toUpperCase()
    }

    if (entityId) {
      where.entityId = entityId
    }

    // Get documents with pagination
    const [documents, total] = await Promise.all([
      prisma.upload.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          filename: true,
          originalName: true,
          size: true,
          mimeType: true,
          type: true,
          path: true,
          alt: true,
          caption: true,
          entityId: true,
          createdAt: true,
        },
      }),
      prisma.upload.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: {
        documents: documents.map(doc => ({
          ...doc,
          title: doc.alt,
          description: doc.caption,
        })),
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    })
  } catch (error) {
    console.error('Error fetching documents:', error)
    return NextResponse.json(
      { error: 'Failed to fetch documents' },
      { status: 500 }
    )
  }
}

// DELETE /api/upload/documents - Delete document
export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const documentId = searchParams.get('id')

    if (!documentId) {
      return NextResponse.json(
        { error: 'Document ID is required' },
        { status: 400 }
      )
    }

    // Find the document
    const document = await prisma.upload.findFirst({
      where: {
        id: documentId,
        uploadedById: session.user.id,
      },
    })

    if (!document) {
      return NextResponse.json(
        { error: 'Document not found' },
        { status: 404 }
      )
    }

    // Delete from database
    await prisma.upload.delete({
      where: { id: documentId },
    })

    // Delete physical file (async, don't wait)
    import('@/lib/upload').then(({ deleteFile }) => {
      deleteFile(document.path).catch(console.error)
    })

    return NextResponse.json({
      success: true,
      message: 'Document deleted successfully',
    })
  } catch (error) {
    console.error('Error deleting document:', error)
    return NextResponse.json(
      { error: 'Failed to delete document' },
      { status: 500 }
    )
  }
}

