import { useState, useEffect } from 'react'
import { promptsService } from '../services'
import { useAuth } from '../context/AuthContext'
import type { Prompt, CreatePromptRequest, UpdatePromptRequest } from '../types'

export default function PromptsPage() {
  const { user } = useAuth()
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  
  // Modal state
  const [showModal, setShowModal] = useState(false)
  const [editingPrompt, setEditingPrompt] = useState<Prompt | null>(null)
  const [formData, setFormData] = useState({
    title: '',
    body: '',
    kind_code: 'generation',
    is_public: false,
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadPrompts()
  }, [])

  const loadPrompts = async () => {
    try {
      const data = await promptsService.list()
      setPrompts(data.items || [])
    } catch (err) {
      setError('Failed to load prompts')
    } finally {
      setLoading(false)
    }
  }

  const openCreateModal = () => {
    setEditingPrompt(null)
    setFormData({ title: '', body: '', kind_code: 'generation', is_public: false })
    setShowModal(true)
  }

  const openEditModal = (prompt: Prompt) => {
    setEditingPrompt(prompt)
    setFormData({
      title: prompt.title,
      body: prompt.body,
      kind_code: prompt.kind || 'generation',
      is_public: prompt.is_public,
    })
    setShowModal(true)
  }

  const closeModal = () => {
    setShowModal(false)
    setEditingPrompt(null)
    setFormData({ title: '', body: '', kind_code: 'generation', is_public: false })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)

    try {
      if (editingPrompt) {
        const updateData: UpdatePromptRequest = {
          title: formData.title,
          body: formData.body,
          kind_code: formData.kind_code,
          is_public: formData.is_public,
        }
        await promptsService.update(editingPrompt.id, updateData)
        setSuccess('Prompt updated successfully!')
      } else {
        const createData: CreatePromptRequest = {
          title: formData.title,
          body: formData.body,
          kind_code: formData.kind_code,
          is_public: formData.is_public,
        }
        await promptsService.create(createData)
        setSuccess('Prompt created successfully!')
      }
      closeModal()
      loadPrompts()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to save prompt')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (prompt: Prompt) => {
    if (!confirm(`Are you sure you want to delete "${prompt.title}"?`)) return

    setError('')
    setSuccess('')

    try {
      await promptsService.delete(prompt.id)
      setSuccess('Prompt deleted successfully!')
      setPrompts(prompts.filter(p => p.id !== prompt.id))
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to delete prompt')
    }
  }

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  // Check if current user can edit/delete a prompt
  const canEditPrompt = (prompt: Prompt) => {
    if (!user) return false
    // User can edit if they own the prompt OR if they're an admin
    return prompt.created_by === user.id || user.role_id === 1
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Prompt Templates</h1>
          <p className="text-gray-500 mt-1">
            Create and manage reusable prompt templates
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 transition-colors"
        >
          <i className="fas fa-plus"></i>
          New Prompt
        </button>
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

      {/* Prompts Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin"></div>
        </div>
      ) : prompts.length === 0 ? (
        <div className="card text-center py-12">
          <div className="w-16 h-16 mx-auto bg-gray-100 rounded-full flex items-center justify-center mb-4">
            <i className="fas fa-file-lines text-2xl text-gray-400"></i>
          </div>
          <h3 className="text-lg font-medium text-gray-800">No prompts yet</h3>
          <p className="text-gray-500 mt-1">Create your first prompt template</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {prompts.map((prompt) => (
            <div key={prompt.id} className="card hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-gray-800">{prompt.title}</h3>
                  <span
                    className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                      prompt.is_public
                        ? 'bg-green-100 text-green-700'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {prompt.is_public ? 'Public' : 'Private'}
                  </span>
                  {prompt.is_public && prompt.created_by !== user?.id && (
                    <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-blue-100 text-blue-700">
                      Shared
                    </span>
                  )}
                </div>
                {canEditPrompt(prompt) && (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(prompt)}
                      className="p-2 text-gray-400 hover:text-primary-500 hover:bg-primary-50 rounded-lg transition-colors"
                      title="Edit prompt"
                    >
                      <i className="fas fa-pen"></i>
                    </button>
                    <button
                      onClick={() => handleDelete(prompt)}
                      className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      title="Delete prompt"
                    >
                      <i className="fas fa-trash"></i>
                    </button>
                  </div>
                )}
              </div>
              <p className="text-sm text-gray-600 line-clamp-3 mb-3">
                {prompt.body}
              </p>
              <p className="text-xs text-gray-400">
                Created {formatDate(prompt.created_at)}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-800">
                {editingPrompt ? 'Edit Prompt' : 'Create New Prompt'}
              </h2>
              <button
                onClick={closeModal}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <i className="fas fa-times text-xl"></i>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Prompt Name
                  </label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    placeholder="e.g., Multiple Choice Questions"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Prompt Body
                  </label>
                  <textarea
                    value={formData.body}
                    onChange={(e) => setFormData({ ...formData, body: e.target.value })}
                    className="w-full h-40 px-4 py-3 border border-gray-300 rounded-lg resize-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    placeholder="Enter the prompt instructions for the AI..."
                    required
                  />
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="is_public"
                    checked={formData.is_public}
                    onChange={(e) => setFormData({ ...formData, is_public: e.target.checked })}
                    className="w-4 h-4 text-primary-500 rounded focus:ring-primary-500"
                  />
                  <label htmlFor="is_public" className="text-sm text-gray-700">
                    Make this prompt public (visible to all users)
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 transition-colors disabled:opacity-50"
                >
                  {saving ? (
                    <span className="flex items-center gap-2">
                      <i className="fas fa-spinner fa-spin"></i>
                      Saving...
                    </span>
                  ) : editingPrompt ? (
                    'Update Prompt'
                  ) : (
                    'Create Prompt'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
