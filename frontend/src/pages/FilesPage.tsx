import { useState, useEffect, useRef } from 'react'
import { filesService } from '../services'
import type { FileRecord } from '../types'

export default function FilesPage() {
  const [files, setFiles] = useState<FileRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  // File preview modal state
  const [previewFile, setPreviewFile] = useState<FileRecord | null>(null)
  const [previewContent, setPreviewContent] = useState<string>('')
  const [previewLoading, setPreviewLoading] = useState(false)

  // Separate files into source files and generated files
  const sourceFiles = files.filter(f => !f.rel_path.includes('generations'))
  const generatedFiles = files.filter(f => f.rel_path.includes('generations'))

  useEffect(() => {
    loadFiles()
  }, [])

  const loadFiles = async () => {
    try {
      const data = await filesService.list()
      setFiles(data.items || [])
    } catch (err) {
      setError('Failed to load files')
    } finally {
      setLoading(false)
    }
  }

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setError('')
    setSuccess('')
    setUploading(true)

    try {
      await filesService.uploadFile(file)
      setSuccess(`"${file.name}" uploaded successfully!`)
      loadFiles()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to upload file')
    } finally {
      setUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleDelete = async (file: FileRecord) => {
    if (!confirm(`Are you sure you want to delete "${file.filename}"?`)) return

    setError('')
    setSuccess('')

    try {
      await filesService.delete(file.id)
      setSuccess(`"${file.filename}" deleted successfully!`)
      setFiles(files.filter(f => f.id !== file.id))
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to delete file')
    }
  }

  const handlePreview = async (file: FileRecord) => {
    setPreviewFile(file)
    setPreviewLoading(true)
    setPreviewContent('')

    try {
      const content = await filesService.getContent(file.id)
      setPreviewContent(content)
    } catch (err: any) {
      setPreviewContent(`Error loading file: ${err.response?.data?.detail || 'Unable to fetch content'}`)
    } finally {
      setPreviewLoading(false)
    }
  }

  const closePreview = () => {
    setPreviewFile(null)
    setPreviewContent('')
  }

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase()
    switch (ext) {
      case 'pdf':
        return 'fa-file-pdf text-red-500'
      case 'doc':
      case 'docx':
        return 'fa-file-word text-blue-500'
      case 'txt':
        return 'fa-file-lines text-gray-500'
      case 'md':
        return 'fa-file-code text-purple-500'
      default:
        return 'fa-file text-gray-400'
    }
  }

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  // Reusable file list component with scrollable area
  const FileList = ({ 
    files, 
    emptyTitle, 
    emptyMessage,
    iconClass,
    emptyIcon
  }: { 
    files: FileRecord[]
    emptyTitle: string
    emptyMessage: React.ReactNode
    iconClass: string
    emptyIcon: string
  }) => {
    if (files.length === 0) {
      return (
        <div className="text-center py-8">
          <div className="w-12 h-12 mx-auto bg-gray-100 rounded-full flex items-center justify-center mb-3">
            <i className={`fas ${emptyIcon} text-xl text-gray-400`}></i>
          </div>
          <h3 className="font-medium text-gray-700">{emptyTitle}</h3>
          <p className="text-sm text-gray-500 mt-1">{emptyMessage}</p>
        </div>
      )
    }

    return (
      <div className="max-h-[400px] overflow-y-auto divide-y divide-gray-100">
        {files.map((file) => (
          <div
            key={file.id}
            className="flex items-center gap-4 p-3 hover:bg-gray-50 transition-colors rounded-lg cursor-pointer group"
            onClick={() => handlePreview(file)}
          >
            <div className={`w-10 h-10 ${iconClass} rounded-lg flex items-center justify-center`}>
              <i className={`fas ${getFileIcon(file.filename)} text-lg`}></i>
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-gray-800 truncate group-hover:text-primary-600 transition-colors">
                {file.filename}
              </p>
              <p className="text-sm text-gray-500">
                {formatSize(file.size_bytes)} • {formatDate(file.discovered_at)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  handlePreview(file)
                }}
                className="p-2 text-gray-400 hover:text-primary-500 hover:bg-primary-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                title="View file"
              >
                <i className="fas fa-eye"></i>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  handleDelete(file)
                }}
                className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                title="Delete file"
              >
                <i className="fas fa-trash"></i>
              </button>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">My Files</h1>
          <p className="text-gray-500 mt-1">
            Manage your course materials and generated results
          </p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileSelect}
            accept=".txt,.pdf,.doc,.docx,.md"
            className="hidden"
            id="file-upload"
          />
          <label
            htmlFor="file-upload"
            className={`inline-flex items-center gap-2 px-4 py-2.5 bg-primary-500 text-white font-medium rounded-lg cursor-pointer hover:bg-primary-600 transition-colors ${
              uploading ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          >
            {uploading ? (
              <>
                <i className="fas fa-spinner fa-spin"></i>
                Uploading...
              </>
            ) : (
              <>
                <i className="fas fa-upload"></i>
                Upload File
              </>
            )}
          </label>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
          <i className="fas fa-exclamation-circle text-red-500"></i>
          <p className="text-red-700">{error}</p>
          <button onClick={() => setError('')} className="ml-auto text-red-400 hover:text-red-600">
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      {success && (
        <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-lg flex items-center gap-3">
          <i className="fas fa-check-circle text-green-500"></i>
          <p className="text-green-700">{success}</p>
          <button onClick={() => setSuccess('')} className="ml-auto text-green-400 hover:text-green-600">
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      {/* Files Sections */}
      <div className="space-y-6">
        {loading ? (
          <div className="card flex items-center justify-center py-12">
            <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin"></div>
          </div>
        ) : (
          <>
            {/* Source Files Section */}
            <div className="card">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-gray-200">
                <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                  <i className="fas fa-file-import text-blue-600"></i>
                </div>
                <div>
                  <h2 className="font-semibold text-gray-800">Source Files</h2>
                  <p className="text-xs text-gray-500">Uploaded course materials and input documents</p>
                </div>
                <span className="ml-auto px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-700 rounded-full">
                  {sourceFiles.length}
                </span>
              </div>

              <FileList 
                files={sourceFiles}
                emptyTitle="No source files yet"
                emptyMessage="Upload files to use as input for question generation"
                iconClass="bg-gray-100"
                emptyIcon="fa-folder-open"
              />
            </div>

            {/* Generated Files Section */}
            <div className="card">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-gray-200">
                <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                  <i className="fas fa-wand-magic-sparkles text-green-600"></i>
                </div>
                <div>
                  <h2 className="font-semibold text-gray-800">Generated Results</h2>
                  <p className="text-xs text-gray-500">AI-generated questions and answers</p>
                </div>
                <span className="ml-auto px-2 py-0.5 text-xs font-medium bg-green-100 text-green-700 rounded-full">
                  {generatedFiles.length}
                </span>
              </div>

              <FileList 
                files={generatedFiles}
                emptyTitle="No generated files yet"
                emptyMessage={
                  <>
                    Go to <a href="/generate" className="text-primary-500 hover:underline">Generate Questions</a> to create new content
                  </>
                }
                iconClass="bg-green-100"
                emptyIcon="fa-lightbulb"
              />
            </div>
          </>
        )}
      </div>

      {/* Info Card */}
      <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <div className="flex items-start gap-3">
          <i className="fas fa-info-circle text-blue-500 mt-0.5"></i>
          <div>
            <p className="font-medium text-blue-800">Click on any file to preview its content</p>
            <p className="text-sm text-blue-700 mt-1">
              Supported file types: PDF, Word documents (.doc, .docx), plain text (.txt), and Markdown (.md).
            </p>
          </div>
        </div>
      </div>

      {/* File Preview Modal */}
      {previewFile && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                  previewFile.rel_path.includes('generations') ? 'bg-green-100' : 'bg-blue-100'
                }`}>
                  <i className={`fas ${getFileIcon(previewFile.filename)} text-lg`}></i>
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-gray-800 truncate max-w-md">
                    {previewFile.filename}
                  </h2>
                  <p className="text-sm text-gray-500">
                    {formatSize(previewFile.size_bytes)} • {formatDate(previewFile.discovered_at)}
                  </p>
                </div>
              </div>
              <button
                onClick={closePreview}
                className="text-gray-400 hover:text-gray-600 transition-colors p-2"
              >
                <i className="fas fa-times text-xl"></i>
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-auto p-5">
              {previewLoading ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin"></div>
                  <p className="mt-4 text-gray-600">Loading file content...</p>
                </div>
              ) : (
                <pre className="whitespace-pre-wrap text-sm bg-gray-50 p-4 rounded-lg border border-gray-200 font-mono">
                  {previewContent}
                </pre>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between p-4 border-t border-gray-200 bg-gray-50 rounded-b-xl">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(previewContent)
                }}
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-colors"
                disabled={previewLoading}
              >
                <i className="fas fa-copy mr-2"></i>
                Copy Content
              </button>
              <button
                onClick={closePreview}
                className="px-4 py-2 text-sm bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
