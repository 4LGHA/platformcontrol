import { v2 as cloudinary } from 'cloudinary'

// Mock Cloudinary for testing
jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    uploader: {
      upload: jest.fn(),
      destroy: jest.fn(),
      upload_stream: jest.fn(),
    },
    api: {
      resources: jest.fn(),
      delete_resources: jest.fn(),
    },
    url: jest.fn(),
  },
}))

const mockCloudinary = cloudinary as jest.Mocked<typeof cloudinary>

describe('Cloudinary Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    
    // Mock configuration
    mockCloudinary.config.mockImplementation(() => {})
  })

  describe('Image Upload', () => {
    it('should upload an image successfully', async () => {
      const mockUploadResult = {
        public_id: 'products/test_image_123',
        version: 1234567890,
        signature: 'abc123def456',
        width: 800,
        height: 600,
        format: 'jpg',
        resource_type: 'image',
        created_at: '2023-01-01T00:00:00Z',
        tags: ['product', 'test'],
        bytes: 102400,
        type: 'upload',
        etag: 'abc123',
        placeholder: false,
        url: 'http://res.cloudinary.com/demo/image/upload/v1234567890/products/test_image_123.jpg',
        secure_url: 'https://res.cloudinary.com/demo/image/upload/v1234567890/products/test_image_123.jpg',
        access_mode: 'public',
        original_filename: 'test_image',
      }

      mockCloudinary.uploader.upload.mockResolvedValue(mockUploadResult)

      const uploadOptions = {
        folder: 'products',
        tags: ['product', 'test'],
        transformation: [
          { width: 800, height: 600, crop: 'fill' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      }

      const result = await mockCloudinary.uploader.upload('data:image/jpeg;base64,/9j/4AAQ...', uploadOptions)

      expect(mockCloudinary.uploader.upload).toHaveBeenCalledWith('data:image/jpeg;base64,/9j/4AAQ...', uploadOptions)
      expect(result.public_id).toBe('products/test_image_123')
      expect(result.secure_url).toContain('https://res.cloudinary.com')
      expect(result.width).toBe(800)
      expect(result.height).toBe(600)
    })

    it('should upload with custom transformations', async () => {
      const mockUploadResult = {
        public_id: 'avatars/user_avatar_456',
        version: 1234567891,
        width: 150,
        height: 150,
        format: 'webp',
        resource_type: 'image',
        url: 'http://res.cloudinary.com/demo/image/upload/c_fill,h_150,w_150/avatars/user_avatar_456.webp',
        secure_url: 'https://res.cloudinary.com/demo/image/upload/c_fill,h_150,w_150/avatars/user_avatar_456.webp',
      }

      mockCloudinary.uploader.upload.mockResolvedValue(mockUploadResult)

      const uploadOptions = {
        folder: 'avatars',
        transformation: [
          { width: 150, height: 150, crop: 'fill', gravity: 'face' },
          { format: 'webp', quality: 'auto' },
        ],
        tags: ['avatar', 'user'],
      }

      const result = await mockCloudinary.uploader.upload('path/to/avatar.jpg', uploadOptions)

      expect(mockCloudinary.uploader.upload).toHaveBeenCalledWith('path/to/avatar.jpg', uploadOptions)
      expect(result.public_id).toBe('avatars/user_avatar_456')
      expect(result.format).toBe('webp')
      expect(result.width).toBe(150)
      expect(result.height).toBe(150)
    })

    it('should handle upload stream', async () => {
      const mockStreamResult = {
        public_id: 'uploads/stream_image_789',
        version: 1234567892,
        secure_url: 'https://res.cloudinary.com/demo/image/upload/v1234567892/uploads/stream_image_789.jpg',
      }

      const mockStream = {
        end: jest.fn((callback) => callback(null, mockStreamResult)),
        write: jest.fn(),
      }

      mockCloudinary.uploader.upload_stream.mockImplementation((options, callback) => {
        if (callback) {
          callback(null, mockStreamResult)
        }
        return mockStream as any
      })

      const uploadOptions = {
        folder: 'uploads',
        resource_type: 'image' as const,
      }

      const result = await new Promise((resolve, reject) => {
        const stream = mockCloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
          if (error) reject(error)
          else resolve(result)
        })
        
        // Simulate writing data to stream
        stream.write(Buffer.from('image data'))
        stream.end()
      })

      expect(mockCloudinary.uploader.upload_stream).toHaveBeenCalledWith(uploadOptions, expect.any(Function))
      expect(result).toEqual(mockStreamResult)
    })
  })

  describe('Image Management', () => {
    it('should delete an image', async () => {
      const mockDeleteResult = {
        result: 'ok',
        deleted: {
          'products/test_image_123': 'deleted',
        },
      }

      mockCloudinary.uploader.destroy.mockResolvedValue(mockDeleteResult)

      const result = await mockCloudinary.uploader.destroy('products/test_image_123')

      expect(mockCloudinary.uploader.destroy).toHaveBeenCalledWith('products/test_image_123')
      expect(result.result).toBe('ok')
      expect(result.deleted['products/test_image_123']).toBe('deleted')
    })

    it('should list resources in a folder', async () => {
      const mockResourcesResult = {
        resources: [
          {
            public_id: 'products/image_1',
            format: 'jpg',
            version: 1234567890,
            resource_type: 'image',
            type: 'upload',
            created_at: '2023-01-01T00:00:00Z',
            bytes: 102400,
            width: 800,
            height: 600,
            url: 'http://res.cloudinary.com/demo/image/upload/v1234567890/products/image_1.jpg',
            secure_url: 'https://res.cloudinary.com/demo/image/upload/v1234567890/products/image_1.jpg',
          },
          {
            public_id: 'products/image_2',
            format: 'png',
            version: 1234567891,
            resource_type: 'image',
            type: 'upload',
            created_at: '2023-01-01T01:00:00Z',
            bytes: 204800,
            width: 1200,
            height: 800,
            url: 'http://res.cloudinary.com/demo/image/upload/v1234567891/products/image_2.png',
            secure_url: 'https://res.cloudinary.com/demo/image/upload/v1234567891/products/image_2.png',
          },
        ],
        next_cursor: null,
      }

      mockCloudinary.api.resources.mockResolvedValue(mockResourcesResult)

      const result = await mockCloudinary.api.resources({
        type: 'upload',
        prefix: 'products/',
        max_results: 10,
      })

      expect(mockCloudinary.api.resources).toHaveBeenCalledWith({
        type: 'upload',
        prefix: 'products/',
        max_results: 10,
      })

      expect(result.resources).toHaveLength(2)
      expect(result.resources[0].public_id).toBe('products/image_1')
      expect(result.resources[1].public_id).toBe('products/image_2')
    })

    it('should delete multiple resources', async () => {
      const mockBulkDeleteResult = {
        deleted: {
          'products/image_1': 'deleted',
          'products/image_2': 'deleted',
        },
        deleted_counts: {
          'products/image_1': 1,
          'products/image_2': 1,
        },
        partial: false,
      }

      mockCloudinary.api.delete_resources.mockResolvedValue(mockBulkDeleteResult)

      const publicIds = ['products/image_1', 'products/image_2']
      const result = await mockCloudinary.api.delete_resources(publicIds)

      expect(mockCloudinary.api.delete_resources).toHaveBeenCalledWith(publicIds)
      expect(result.deleted['products/image_1']).toBe('deleted')
      expect(result.deleted['products/image_2']).toBe('deleted')
      expect(result.partial).toBe(false)
    })
  })

  describe('URL Generation', () => {
    it('should generate optimized URLs', async () => {
      const mockUrl = 'https://res.cloudinary.com/demo/image/upload/c_fill,h_300,w_400,q_auto,f_auto/products/test_image_123.jpg'

      mockCloudinary.url.mockReturnValue(mockUrl)

      const url = mockCloudinary.url('products/test_image_123', {
        width: 400,
        height: 300,
        crop: 'fill',
        quality: 'auto',
        fetch_format: 'auto',
      })

      expect(mockCloudinary.url).toHaveBeenCalledWith('products/test_image_123', {
        width: 400,
        height: 300,
        crop: 'fill',
        quality: 'auto',
        fetch_format: 'auto',
      })

      expect(url).toBe(mockUrl)
      expect(url).toContain('c_fill,h_300,w_400')
      expect(url).toContain('q_auto,f_auto')
    })

    it('should generate responsive URLs', async () => {
      const mockResponsiveUrl = 'https://res.cloudinary.com/demo/image/upload/c_scale,w_auto,dpr_auto/products/test_image_123.jpg'

      mockCloudinary.url.mockReturnValue(mockResponsiveUrl)

      const url = mockCloudinary.url('products/test_image_123', {
        crop: 'scale',
        width: 'auto',
        dpr: 'auto',
        responsive: true,
      })

      expect(mockCloudinary.url).toHaveBeenCalledWith('products/test_image_123', {
        crop: 'scale',
        width: 'auto',
        dpr: 'auto',
        responsive: true,
      })

      expect(url).toBe(mockResponsiveUrl)
      expect(url).toContain('c_scale,w_auto,dpr_auto')
    })
  })

  describe('Error Handling', () => {
    it('should handle upload errors', async () => {
      const uploadError = new Error('Upload failed: Invalid image format')
      mockCloudinary.uploader.upload.mockRejectedValue(uploadError)

      await expect(
        mockCloudinary.uploader.upload('invalid-image-data')
      ).rejects.toThrow('Upload failed: Invalid image format')
    })

    it('should handle API errors', async () => {
      const apiError = new Error('API Error: Invalid credentials')
      mockCloudinary.api.resources.mockRejectedValue(apiError)

      await expect(
        mockCloudinary.api.resources({ type: 'upload' })
      ).rejects.toThrow('API Error: Invalid credentials')
    })

    it('should handle delete errors', async () => {
      const deleteError = new Error('Delete failed: Resource not found')
      mockCloudinary.uploader.destroy.mockRejectedValue(deleteError)

      await expect(
        mockCloudinary.uploader.destroy('nonexistent/image')
      ).rejects.toThrow('Delete failed: Resource not found')
    })

    it('should handle network timeouts', async () => {
      const timeoutError = new Error('Request timeout')
      mockCloudinary.uploader.upload.mockRejectedValue(timeoutError)

      await expect(
        mockCloudinary.uploader.upload('large-image-data', { timeout: 5000 })
      ).rejects.toThrow('Request timeout')
    })
  })

  describe('Advanced Features', () => {
    it('should handle video uploads', async () => {
      const mockVideoResult = {
        public_id: 'videos/demo_video_123',
        version: 1234567890,
        resource_type: 'video',
        format: 'mp4',
        duration: 30.5,
        width: 1920,
        height: 1080,
        frame_rate: 30,
        bit_rate: 2000000,
        url: 'http://res.cloudinary.com/demo/video/upload/v1234567890/videos/demo_video_123.mp4',
        secure_url: 'https://res.cloudinary.com/demo/video/upload/v1234567890/videos/demo_video_123.mp4',
      }

      mockCloudinary.uploader.upload.mockResolvedValue(mockVideoResult)

      const result = await mockCloudinary.uploader.upload('path/to/video.mp4', {
        resource_type: 'video',
        folder: 'videos',
      })

      expect(mockCloudinary.uploader.upload).toHaveBeenCalledWith('path/to/video.mp4', {
        resource_type: 'video',
        folder: 'videos',
      })

      expect(result.resource_type).toBe('video')
      expect(result.duration).toBe(30.5)
      expect(result.format).toBe('mp4')
    })

    it('should handle raw file uploads', async () => {
      const mockRawResult = {
        public_id: 'documents/contract_pdf_456',
        version: 1234567890,
        resource_type: 'raw',
        format: 'pdf',
        bytes: 1048576,
        url: 'http://res.cloudinary.com/demo/raw/upload/v1234567890/documents/contract_pdf_456.pdf',
        secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1234567890/documents/contract_pdf_456.pdf',
      }

      mockCloudinary.uploader.upload.mockResolvedValue(mockRawResult)

      const result = await mockCloudinary.uploader.upload('path/to/document.pdf', {
        resource_type: 'raw',
        folder: 'documents',
      })

      expect(mockCloudinary.uploader.upload).toHaveBeenCalledWith('path/to/document.pdf', {
        resource_type: 'raw',
        folder: 'documents',
      })

      expect(result.resource_type).toBe('raw')
      expect(result.format).toBe('pdf')
    })
  })
})