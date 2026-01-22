// User types
export interface User {
  id: string
  first_name: string
  last_name: string
  username: string | null
  email: string | null
  role_id: number
  is_active: boolean
  last_login_at: string | null
  must_change_password: boolean
  created_at: string
  updated_at: string
}

export interface LoginRequest {
  first_name: string
  last_name: string
  password: string
}

export interface LoginResponse {
  access_token: string
  token_type: string
  user: User
}

export interface CreateUserRequest {
  first_name: string
  last_name: string
  password: string
  role_id?: number
  username?: string
  email?: string
  is_active?: boolean
  must_change_password?: boolean
}

// File types
export interface FileRecord {
  id: string
  filename: string
  rel_path: string
  mime_type: string
  size_bytes: number
  checksum_sha1: string
  is_public: boolean
  created_by: string | null
  discovered_at: string
  updated_at: string
}

export interface FilesResponse {
  items: FileRecord[]
  limit: number
  offset: number
  count: number
}

// Prompt types
export interface Prompt {
  id: string
  title: string
  body: string
  kind: string
  metadata: Record<string, unknown>
  is_public: boolean
  created_by: string | null
  created_at: string
  updated_at: string
  duplicate?: boolean
  note?: string | null
}

export interface PromptsResponse {
  items: Prompt[]
  limit: number
  offset: number
  count: number
}

export interface CreatePromptRequest {
  title: string
  body: string
  kind_code: string
  is_public?: boolean
  metadata?: Record<string, unknown>
}

export interface UpdatePromptRequest {
  title?: string
  body?: string
  kind_code?: string
  is_public?: boolean
  metadata?: Record<string, unknown>
}

// API Key types
export interface ApiKeyInfo {
  provider: string
  last4: string
  updated_at: string
}

export interface SetApiKeyRequest {
  provider: string
  api_key_plain: string
}

// Generation types
export type Provider = 'openai' | 'gemini' | 'xai' | 'deepseek'
export type FormatType = 'mcq-4' | 'true-false' | 'short-answer' | ''

export interface GenerateFromFileRequest {
  prompt_id: string
  prompt_append?: string
  source_file_id: string
  generate_provider: Provider
  check_provider: Provider
  is_harder?: boolean
  required_format?: FormatType
  output_public?: boolean
  output_rel_dir?: string
}

export interface GenerateFromTextRequest {
  prompt_id: string
  prompt_append?: string
  source_text: string
  generate_provider: Provider
  check_provider: Provider
  is_harder?: boolean
  required_format?: FormatType
  output_public?: boolean
  output_rel_dir?: string
}

export interface GenerationResult {
  job_id: string
  status: string
  output_rel_path: string
  output_filename: string
  file_record: FileRecord
  generated_text: string        // The actual generated Q&A
  validation_result: string     // The checker's response (valid/invalid)
  is_valid: boolean             // Boolean for easy checking
  final_text: string            // Backward compat (now same as generated_text)
  models: {
    generate: { provider: string; model: string }
    check: { provider: string; model: string }
  }
  input_saved_file?: FileRecord
  timing: {
    generate_s: number
    check_s: number
    total_s: number
  }
}
