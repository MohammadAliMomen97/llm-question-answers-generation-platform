import { useState, useEffect } from 'react'
import { apiKeysService } from '../services'
import { useAuth } from '../context/AuthContext'
import type { ApiKeyInfo } from '../types'

type Provider = 'openai' | 'gemini' | 'xai' | 'deepseek'

// SVG icons for each provider
const ProviderIcons: Record<Provider, JSX.Element> = {
  openai: (
    <svg className="w-7 h-7 text-white" viewBox="0 0 24 24" fill="currentColor">
      <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.8956zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/>
    </svg>
  ),
  gemini: (
    <svg className="w-7 h-7" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  ),
  xai: (
    <span className="text-white font-bold text-2xl">𝕏</span>
  ),
  deepseek: (
    <span className="text-white font-bold text-lg">DS</span>
  ),
}

const PROVIDERS: { id: Provider; name: string; description: string; bgClass: string; borderClass?: string }[] = [
  { 
    id: 'openai', 
    name: 'OpenAI', 
    description: 'GPT-5 and other OpenAI models',
    bgClass: 'bg-gray-900',
  },
  { 
    id: 'gemini', 
    name: 'Google Gemini', 
    description: 'Gemini 2.5 Pro and other Google models',
    bgClass: 'bg-white',
    borderClass: 'border border-gray-200',
  },
  { 
    id: 'xai', 
    name: 'xAI', 
    description: 'Grok 4 and other xAI models',
    bgClass: 'bg-black',
  },
  { 
    id: 'deepseek', 
    name: 'DeepSeek', 
    description: 'DeepSeek V3.2 and other models',
    bgClass: 'bg-gradient-to-br from-blue-500 to-blue-700',
  },
]

export default function ApiKeysPage() {
  const { user } = useAuth()
  const [apiKeys, setApiKeys] = useState<ApiKeyInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  
  // Modal state
  const [showModal, setShowModal] = useState(false)
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (user) loadApiKeys()
  }, [user])

  const loadApiKeys = async () => {
    if (!user) return
    try {
      const data = await apiKeysService.list(user.id)
      setApiKeys(data)
    } catch (err) {
      setError('Failed to load API keys')
    } finally {
      setLoading(false)
    }
  }

  const getKeyForProvider = (provider: Provider): ApiKeyInfo | undefined => {
    return apiKeys.find(k => k.provider === provider)
  }

  const openModal = (provider: Provider) => {
    setSelectedProvider(provider)
    setApiKeyInput('')
    setShowModal(true)
  }

  const closeModal = () => {
    setShowModal(false)
    setSelectedProvider(null)
    setApiKeyInput('')
  }

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedProvider || !user) return

    setError('')
    setSaving(true)

    try {
      await apiKeysService.set(user.id, {
        provider: selectedProvider,
        api_key_plain: apiKeyInput,
      })
      setSuccess(`API key for ${PROVIDERS.find(p => p.id === selectedProvider)?.name} saved successfully!`)
      closeModal()
      loadApiKeys()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to save API key')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteKey = async (provider: Provider) => {
    if (!user) return
    const providerName = PROVIDERS.find(p => p.id === provider)?.name
    if (!confirm(`Are you sure you want to delete the API key for ${providerName}?`)) return

    setError('')
    setSuccess('')

    try {
      await apiKeysService.delete(user.id, provider)
      setSuccess(`API key for ${providerName} deleted successfully!`)
      loadApiKeys()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to delete API key')
    }
  }

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-800">API Keys</h1>
        <p className="text-gray-500 mt-1">
          Manage your AI provider API keys for question generation
        </p>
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

      {/* Provider Cards */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin"></div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {PROVIDERS.map((provider) => {
            const keyInfo = getKeyForProvider(provider.id)
            const hasKey = !!keyInfo

            return (
              <div key={provider.id} className="provider-card card hover:shadow-md transition-shadow border-2 border-gray-200">
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 ${provider.bgClass} ${provider.borderClass || ''} rounded-xl flex items-center justify-center flex-shrink-0`}>
                    {ProviderIcons[provider.id]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-gray-800 text-lg">{provider.name}</h3>
                      {hasKey ? (
                        <span className="px-2 py-0.5 text-xs font-medium bg-green-100 text-green-700 rounded-full">
                          <i className="fas fa-check mr-1"></i>
                          Configured
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-600 rounded-full">
                          Not Set
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-500 mt-1">{provider.description}</p>
                    
                    {hasKey && keyInfo && (
                      <div className="mt-3 p-3 bg-gray-50 rounded-lg">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-gray-600 font-mono">
                            ****{keyInfo.last4}
                          </span>
                        </div>
                        <p className="text-xs text-gray-400 mt-1">
                          Updated {formatDate(keyInfo.updated_at)}
                        </p>
                      </div>
                    )}

                    <div className="flex items-center gap-2 mt-4">
                      <button
                        onClick={() => openModal(provider.id)}
                        className="px-4 py-2 text-sm bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors font-medium"
                      >
                        {hasKey ? 'Update Key' : 'Add Key'}
                      </button>
                      {hasKey && (
                        <button
                          onClick={() => handleDeleteKey(provider.id)}
                          className="px-4 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors font-medium"
                        >
                          <i className="fas fa-trash mr-1"></i>
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Security Notice */}
      <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <div className="flex items-start gap-3">
          <i className="fas fa-shield-halved text-blue-500 mt-0.5"></i>
          <div>
            <p className="font-medium text-blue-800">Security Notice</p>
            <p className="text-sm text-blue-700 mt-1">
              Your API keys are encrypted before being stored in the database. 
              Only a hint (first 4 and last 4 characters) is shown for verification.
              Keys are decrypted only when making API calls.
            </p>
          </div>
        </div>
      </div>

      {/* Add/Update Key Modal */}
      {showModal && selectedProvider && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-800">
                {getKeyForProvider(selectedProvider) ? 'Update' : 'Add'} {PROVIDERS.find(p => p.id === selectedProvider)?.name} API Key
              </h2>
              <button
                onClick={closeModal}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <i className="fas fa-times text-xl"></i>
              </button>
            </div>

            <form onSubmit={handleSaveKey} className="p-5">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  API Key
                </label>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 font-mono"
                  placeholder="sk-..."
                  required
                />
                <p className="text-xs text-gray-500 mt-2">
                  Your API key will be encrypted before storage
                </p>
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
                  ) : (
                    'Save API Key'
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
