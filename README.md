# Question Generator - Thesis Project

A web application to help users generate exam questions from course materials using AI.

## Features

- **AI-Powered Question Generation**: Generate exam questions using multiple AI providers (OpenAI, Google Gemini, xAI, DeepSeek)
- **File Management**: Upload and manage course materials (PDF, Word, TXT, Markdown)
- **Prompt Templates**: Create and save reusable prompt templates for different question types
- **User Management**: Admin users can manage other users and their permissions
- **API Key Management**: Each user can configure their own API keys for different AI providers

## Tech Stack

### Backend
- **FastAPI** (Python 3.12)
- **PostgreSQL 17** with Flyway migrations
- **JWT Authentication** with Argon2 password hashing
- **psycopg3** for async database operations

### Frontend
- **React 18** with TypeScript
- **Vite** for build tooling
- **TailwindCSS** for styling
- **React Router** for navigation
- **Axios** for API calls

## Quick Start

### Prerequisites
- Docker and Docker Compose
- Git

### Running the Application

1. Clone the repository:
```bash
git clone <repository-url>
```

2. Start all services:
```bash
docker-compose up -d
```

3. Access the application:
   - **Frontend**: http://localhost:3000
   - **Backend API**: http://localhost:7010

### Default Admin Credentials
- **First Name**: Admin
- **Last Name**: Root
- **Password**: admin123

## Project Structure

```
├── backend/                 # FastAPI backend
│   ├── api.py              # Main API routes
│   ├── database_functions.py
│   ├── generation_page.py  # AI generation logic
│   ├── file_page.py        # File management
│   ├── prompt_page.py      # Prompt templates
│   ├── user_page.py        # User management
│   └── Dockerfile
├── frontend/               # React frontend
│   ├── src/
│   │   ├── components/     # React components
│   │   ├── pages/          # Page components
│   │   ├── services/       # API service layer
│   │   ├── context/        # React context (Auth)
│   │   └── types/          # TypeScript types
│   └── Dockerfile
├── database/
│   ├── db/migration/       # Flyway SQL migrations
│   └── pgdata/             # PostgreSQL data (gitignored)
└── docker-compose.yml
```

## API Endpoints

### Authentication
- `POST /auth/login` - User login

### Users (Admin)
- `GET /users` - List all users
- `POST /users` - Create new user
- `PATCH /users/{id}` - Update user
- `DELETE /users/{id}` - Delete user

### Files
- `GET /files` - List files
- `POST /files/upload` - Upload file
- `DELETE /files/{id}` - Delete file

### Prompts
- `GET /prompts` - List prompts
- `POST /prompts` - Create prompt
- `PATCH /prompts/{id}` - Update prompt
- `DELETE /prompts/{id}` - Delete prompt

### API Keys
- `GET /users/{id}/keys` - List user's API keys
- `POST /users/{id}/keys` - Set API key
- `DELETE /users/{id}/keys/{provider}` - Delete API key

### Generation
- `POST /generate/from-file` - Generate questions from file
- `POST /generate/from-text` - Generate questions from text

## Development

### Frontend Development
```bash
cd frontend
npm install
npm run dev
```

### Rebuilding Containers
```bash
docker-compose build
docker-compose up -d
```

## License

This project is a prototype and part of a thesis and is intended for educational purposes.
