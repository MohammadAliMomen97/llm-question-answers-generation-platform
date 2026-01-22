import { useState, useEffect, useRef } from 'react'
import { filesService, promptsService, generationService } from '../services'
import type { FileRecord, Prompt, GenerationResult, Provider } from '../types'

const PROVIDERS: { id: Provider; name: string; model: string; icon: string; brand?: boolean }[] = [
  { id: 'openai', name: 'OpenAI', model: 'GPT-5', icon: 'fa-robot' },
  { id: 'gemini', name: 'Google', model: 'Gemini 2.5 Pro', icon: 'fa-google', brand: true },
  { id: 'xai', name: 'xAI', model: 'Grok 4', icon: 'fa-x', brand: true },
  { id: 'deepseek', name: 'DeepSeek', model: 'DeepSeek V3.2', icon: 'fa-brain' },
]

type InputMode = 'text' | 'file'

export default function GeneratePage() {
  // Input state
  const [inputMode, setInputMode] = useState<InputMode>('text')
  const [textContent, setTextContent] = useState('')
  const [selectedFileId, setSelectedFileId] = useState('')
  const [files, setFiles] = useState<FileRecord[]>([])
  
  // Prompt state
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const [selectedPromptId, setSelectedPromptId] = useState('')
  const [promptAppend, setPromptAppend] = useState('')
  
  // Generation settings
  const [generateProvider, setGenerateProvider] = useState<Provider>('openai')
  const [checkProvider, setCheckProvider] = useState<Provider>('openai')
  const [isHarder, setIsHarder] = useState(false)
  
  // UI state
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<GenerationResult | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const [filesRes, promptsRes] = await Promise.all([
        filesService.list(),
        promptsService.list(),
      ])
      setFiles(filesRes.items || [])
      setPrompts(promptsRes.items || [])
      
      // Select first prompt by default if available
      if (promptsRes.items?.length > 0) {
        setSelectedPromptId(promptsRes.items[0].id)
      }
    } catch (err) {
      console.error('Failed to load data:', err)
    }
  }

  const handleGenerate = async () => {
    setError('')
    setResult(null)
    
    // Validation
    if (!selectedPromptId) {
      setError('Please select a prompt template.')
      return
    }
    if (inputMode === 'text' && !textContent.trim()) {
      setError('Please enter some content to generate questions from.')
      return
    }
    if (inputMode === 'file' && !selectedFileId) {
      setError('Please select a file.')
      return
    }

    setLoading(true)

    try {
      let response: GenerationResult

      if (inputMode === 'text') {
        response = await generationService.generateFromText({
          prompt_id: selectedPromptId,
          prompt_append: promptAppend || undefined,
          source_text: textContent,
          generate_provider: generateProvider,
          check_provider: checkProvider,
          is_harder: isHarder,
        })
      } else {
        response = await generationService.generateFromFile({
          prompt_id: selectedPromptId,
          prompt_append: promptAppend || undefined,
          source_file_id: selectedFileId,
          generate_provider: generateProvider,
          check_provider: checkProvider,
          is_harder: isHarder,
        })
      }

      setResult(response)
      
      // Scroll to result
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth' })
      }, 100)
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to generate questions. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const copyToClipboard = () => {
    if (result?.final_text) {
      navigator.clipboard.writeText(result.final_text)
    }
  }

  const selectedPrompt = prompts.find(p => p.id === selectedPromptId)

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Generate Questions</h1>
        <p className="text-gray-500 mt-1">
          Create exam questions from your course materials using AI
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content Area */}
        <div className="lg:col-span-2 space-y-6">
          {/* Input Source Card */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-800 mb-4">
              <i className="fas fa-file-alt mr-2 text-primary-500"></i>
              Input Source
            </h2>

            {/* Mode Tabs */}
            <div className="flex space-x-2 mb-4">
              <button
                onClick={() => setInputMode('text')}
                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                  inputMode === 'text'
                    ? 'bg-primary-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <i className="fas fa-keyboard mr-2"></i>
                Text Input
              </button>
              <button
                onClick={() => setInputMode('file')}
                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                  inputMode === 'file'
                    ? 'bg-primary-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <i className="fas fa-file-upload mr-2"></i>
                From File
              </button>
            </div>

            {inputMode === 'text' ? (
              <textarea
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder="Paste your course material, lecture notes, or any educational content here..."
                className="w-full h-64 px-4 py-3 border border-gray-300 rounded-lg resize-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              />
            ) : (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Select a file from your library
                </label>
                <select
                  value={selectedFileId}
                  onChange={(e) => setSelectedFileId(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="">-- Select a file --</option>
                  {files.map((file) => (
                    <option key={file.id} value={file.id}>
                      {file.filename}
                    </option>
                  ))}
                </select>
                {files.length === 0 && (
                  <p className="text-sm text-gray-500 mt-2">
                    <i className="fas fa-info-circle mr-1"></i>
                    No files uploaded yet. Go to "My Files" to upload content.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Prompt Template Card */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-800 mb-4">
              <i className="fas fa-file-lines mr-2 text-primary-500"></i>
              Prompt Template
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Select a prompt template <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedPromptId}
                  onChange={(e) => setSelectedPromptId(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="">-- Select a prompt --</option>
                  {prompts.map((prompt) => (
                    <option key={prompt.id} value={prompt.id}>
                      {prompt.title} {prompt.is_public ? '(Public)' : '(Private)'}
                    </option>
                  ))}
                </select>
              </div>

              {selectedPrompt && (
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500 mb-1">Template Preview:</p>
                  <p className="text-sm text-gray-600 whitespace-pre-wrap line-clamp-4">
                    {selectedPrompt.body}
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Additional instructions (optional)
                </label>
                <textarea
                  value={promptAppend}
                  onChange={(e) => setPromptAppend(e.target.value)}
                  placeholder="Add any extra instructions for this generation..."
                  className="w-full h-20 px-4 py-3 border border-gray-300 rounded-lg resize-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                />
              </div>
            </div>
          </div>

          {/* Result Card */}
          {(result || loading) && (
            <div ref={resultRef} className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-800">
                  <i className="fas fa-lightbulb mr-2 text-yellow-500"></i>
                  Generated Questions
                </h2>
                {result && (
                  <button
                    onClick={copyToClipboard}
                    className="px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                  >
                    <i className="fas fa-copy mr-1"></i>
                    Copy
                  </button>
                )}
              </div>

              {loading ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <div className="w-12 h-12 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin"></div>
                  <p className="mt-4 text-gray-600">Generating questions...</p>
                </div>
              ) : result ? (
                <div>
                  {/* Validation Status Banner */}
                  <div className={`mb-4 p-4 rounded-lg border ${
                    result.is_valid 
                      ? 'bg-green-50 border-green-200' 
                      : 'bg-yellow-50 border-yellow-200'
                  }`}>
                    <div className={`flex items-center gap-2 ${
                      result.is_valid ? 'text-green-700' : 'text-yellow-700'
                    }`}>
                      <i className={`fas ${result.is_valid ? 'fa-check-circle' : 'fa-exclamation-triangle'}`}></i>
                      <span className="font-medium">
                        Generation Complete! — Validation: {result.is_valid ? 'Valid ✓' : 'Needs Review'}
                      </span>
                    </div>
                    {result.validation_result && (
                      <p className="text-sm mt-1 opacity-80">
                        Checker response: "{result.validation_result.trim()}"
                      </p>
                    )}
                  </div>

                  {/* Generated Output File Link */}
                  {result.file_record && (
                    <div className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                            <i className="fas fa-file-lines text-blue-600"></i>
                          </div>
                          <div>
                            <p className="font-medium text-blue-800">Output File Saved</p>
                            <p className="text-sm text-blue-600">{result.output_filename || result.file_record.filename}</p>
                          </div>
                        </div>
                        <a
                          href={`/files`}
                          className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                        >
                          <i className="fas fa-folder-open mr-1"></i>
                          View in Files
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Generated Content */}
                  <div className="prose max-w-none">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-medium text-gray-700">Generated Question & Answer:</p>
                      <button
                        onClick={copyToClipboard}
                        className="px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                      >
                        <i className="fas fa-copy mr-1"></i>
                        Copy
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap text-sm bg-gray-50 p-4 rounded-lg overflow-auto max-h-96 border border-gray-200">
                      {result.generated_text || result.final_text}
                    </pre>
                  </div>

                  {/* Generation Stats */}
                  <div className="mt-4 p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600">
                      <span className="flex items-center gap-1">
                        <i className="fas fa-robot text-primary-500"></i>
                        <strong>Generator:</strong> {result.models?.generate?.provider} / {result.models?.generate?.model}
                      </span>
                      <span className="flex items-center gap-1">
                        <i className="fas fa-check-double text-green-500"></i>
                        <strong>Checker:</strong> {result.models?.check?.provider} / {result.models?.check?.model}
                      </span>
                      <span className="flex items-center gap-1">
                        <i className="fas fa-clock text-blue-500"></i>
                        <strong>Time:</strong> {result.timing?.total_s?.toFixed(1)}s
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Settings Sidebar */}
        <div className="space-y-6">
          {/* AI Provider Cards */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-800 mb-4">
              <i className="fas fa-microchip mr-2 text-primary-500"></i>
              AI Providers
            </h2>
            
            <div className="space-y-4">
              {/* Generate Provider */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Generation Model
                </label>
                <select
                  value={generateProvider}
                  onChange={(e) => setGenerateProvider(e.target.value as Provider)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-base"
                >
                  {PROVIDERS.map((provider) => (
                    <option key={`gen-${provider.id}`} value={provider.id}>
                      {provider.name} ({provider.model})
                    </option>
                  ))}
                </select>
              </div>

              {/* Check Provider */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Review Model
                </label>
                <select
                  value={checkProvider}
                  onChange={(e) => setCheckProvider(e.target.value as Provider)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-base"
                >
                  {PROVIDERS.map((provider) => (
                    <option key={`check-${provider.id}`} value={provider.id}>
                      {provider.name} ({provider.model})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Generation Settings Card */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-800 mb-4">
              <i className="fas fa-sliders mr-2 text-primary-500"></i>
              Options
            </h2>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-sm font-medium text-gray-700">
                    Harder Questions
                  </label>
                  <p className="text-xs text-gray-500">Generate more challenging questions</p>
                </div>
                <button
                  onClick={() => setIsHarder(!isHarder)}
                  className={`relative w-12 h-6 rounded-full transition-colors ${
                    isHarder ? 'bg-primary-500' : 'bg-gray-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                      isHarder ? 'translate-x-6' : ''
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Generate Button */}
          <button
            onClick={handleGenerate}
            disabled={loading || !selectedPromptId}
            className="w-full py-4 bg-primary-500 text-white font-semibold rounded-xl hover:bg-primary-600 focus:ring-4 focus:ring-primary-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-primary-500/30"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <i className="fas fa-spinner fa-spin"></i>
                Generating...
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                <i className="fas fa-wand-magic-sparkles"></i>
                Generate Questions
              </span>
            )}
          </button>

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm text-red-600">
                <i className="fas fa-exclamation-circle mr-1"></i>
                {error}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
