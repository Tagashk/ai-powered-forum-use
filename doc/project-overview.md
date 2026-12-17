# Project Overview

## Product Summary

AI-Powered Forum is a question-and-answer platform where users can:

- Register and authenticate
- Post questions and answers
- Vote and comment on content
- Report problematic content
- Receive notifications
- Use AI-assisted features for drafting and RAG-based responses

## Core Objectives

- Enable high-quality community Q&A discussions
- Provide AI assistance without replacing user ownership of content
- Maintain moderation and reporting workflows
- Support scalable retrieval with document-based grounding (RAG)

## Main Feature Areas

- **Authentication**: account login/session handling
- **Questions**: create, list, detail view, management
- **Answers**: submit answers, evaluate relevance/fit, voting support
- **Comments & Notifications**: engagement and user feedback loops
- **Reporting & Admin**: moderation flows and admin review
- **RAG Documents**: upload PDFs, process chunks/embeddings, grounded AI responses
- **Chatbot**: conversational interface integrated with backend AI services

## Tech Stack (Current)

- **Backend**: Node.js, Express, MySQL
- **Frontend**: React + Vite
- **AI/LLM**: Gemini-based services and embedding workflows
- **Storage**: MySQL for metadata and vectors, local upload directory for documents

## Repository Areas

- `backend/`: API routes, controllers, services, DB schema/migrations, scripts
- `frontend/vite-project/`: React UI, pages, components, API service clients
- `doc/`: documentation for architecture, setup, and shared contracts
