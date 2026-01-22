import api from './api'
import type {
  LoginRequest,
  LoginResponse,
  User,
  CreateUserRequest,
  FileRecord,
  FilesResponse,
  Prompt,
  PromptsResponse,
  CreatePromptRequest,
  UpdatePromptRequest,
  ApiKeyInfo,
  SetApiKeyRequest,
  GenerateFromFileRequest,
  GenerateFromTextRequest,
  GenerationResult,
} from '../types'

// ============ Auth ============
export const authService = {
  login: async (data: LoginRequest): Promise<LoginResponse> => {
    const response = await api.post<LoginResponse>('/auth/login', data)
    return response.data
  },

  getCurrentUser: async (): Promise<User> => {
    const response = await api.get<User>('/users/me')
    return response.data
  },
}

// ============ Users ============
export const usersService = {
  list: async (limit = 100, offset = 0): Promise<User[]> => {
    const response = await api.get<User[]>('/users', {
      params: { limit, offset },
    })
    return response.data
  },

  getById: async (userId: string): Promise<User> => {
    const response = await api.get<User>(`/users/${userId}`)
    return response.data
  },

  create: async (data: CreateUserRequest): Promise<User> => {
    const response = await api.post<User>('/users', data)
    return response.data
  },

  update: async (
    userId: string,
    data: Partial<Omit<CreateUserRequest, 'password'>>
  ): Promise<User> => {
    const response = await api.patch<User>(`/users/${userId}`, data)
    return response.data
  },

  changePassword: async (
    userId: string,
    newPassword: string,
    mustChangePassword = false
  ): Promise<void> => {
    await api.post(`/users/${userId}/password`, {
      new_password: newPassword,
      must_change_password: mustChangePassword,
    })
  },

  deactivate: async (userId: string): Promise<User> => {
    const response = await api.post<User>(`/users/${userId}/deactivate`)
    return response.data
  },

  reactivate: async (userId: string): Promise<User> => {
    const response = await api.post<User>(`/users/${userId}/reactivate`)
    return response.data
  },

  delete: async (userId: string): Promise<void> => {
    await api.delete(`/users/${userId}`)
  },
}

// ============ Files ============
export const filesService = {
  list: async (
    options: {
      rel_dir?: string
      include_private?: boolean
      limit?: number
      offset?: number
    } = {}
  ): Promise<FilesResponse> => {
    const response = await api.get<FilesResponse>('/files', {
      params: {
        rel_dir: options.rel_dir,
        include_private: options.include_private ?? true,
        limit: options.limit ?? 200,
        offset: options.offset ?? 0,
      },
    })
    return response.data
  },

  uploadFile: async (
    file: File,
    isPublic = false
  ): Promise<FileRecord> => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('is_public', String(isPublic))

    const response = await api.post<FileRecord>('/files/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    })
    return response.data
  },

  saveText: async (
    text: string,
    filename?: string,
    isPublic = false
  ): Promise<FileRecord> => {
    const response = await api.post<FileRecord>('/files/text', {
      text,
      filename,
      is_public: isPublic,
    })
    return response.data
  },

  delete: async (fileId: string): Promise<void> => {
    await api.delete(`/files/${fileId}`)
  },

  getContent: async (fileId: string): Promise<string> => {
    const response = await api.get<string>(`/files/${fileId}/content`, {
      responseType: 'text',
      transformResponse: [(data) => data], // Return raw text
    })
    return response.data
  },
}

// ============ Prompts ============
export const promptsService = {
  list: async (
    options: {
      limit?: number
      offset?: number
      public_only?: boolean
    } = {}
  ): Promise<PromptsResponse> => {
    const response = await api.get<PromptsResponse>('/prompts', {
      params: {
        limit: options.limit ?? 100,
        offset: options.offset ?? 0,
        public_only: options.public_only ?? false,
      },
    })
    return response.data
  },

  getById: async (promptId: string): Promise<Prompt> => {
    const response = await api.get<Prompt>(`/prompts/${promptId}`)
    return response.data
  },

  create: async (data: CreatePromptRequest): Promise<Prompt> => {
    const response = await api.post<Prompt>('/prompts', data)
    return response.data
  },

  update: async (
    promptId: string,
    data: UpdatePromptRequest
  ): Promise<Prompt> => {
    const response = await api.patch<Prompt>(`/prompts/${promptId}`, data)
    return response.data
  },

  delete: async (promptId: string): Promise<void> => {
    await api.delete(`/prompts/${promptId}`)
  },
}

// ============ API Keys ============
export const apiKeysService = {
  list: async (userId: string): Promise<ApiKeyInfo[]> => {
    const response = await api.get<ApiKeyInfo[]>(`/users/${userId}/keys`)
    return response.data
  },

  set: async (userId: string, data: SetApiKeyRequest): Promise<ApiKeyInfo> => {
    const response = await api.post<ApiKeyInfo>(`/users/${userId}/keys`, data)
    return response.data
  },

  delete: async (userId: string, provider: string): Promise<void> => {
    await api.delete(`/users/${userId}/keys/${provider}`)
  },
}

// ============ Generation ============
export const generationService = {
  generateFromFile: async (
    data: GenerateFromFileRequest
  ): Promise<GenerationResult> => {
    const response = await api.post<GenerationResult>('/generate/from-file', data)
    return response.data
  },

  generateFromText: async (
    data: GenerateFromTextRequest
  ): Promise<GenerationResult> => {
    const response = await api.post<GenerationResult>('/generate/from-text', data)
    return response.data
  },
}
