

# Atomica | AI-Powered Personal Growth Companion

**A Full-Stack, End-to-End Application Built with AWS, Next.js, FastAPI and GPU-Hosted LLM Inference**

Atomica is an intelligent personal growth platform that combines productivity management, habit tracking and conversational AI. It features Aura, an AI companion powered by a Qwen3-4B language model, with a distributed backend infrastructure deployed on AWS and a separate GPU inference environment on Kaggle.

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?logo=next.js" />
  <img src="https://img.shields.io/badge/React-UI-61DAFB?logo=react" />
  <img src="https://img.shields.io/badge/TypeScript-Type%20Safe-3178C6?logo=typescript" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss" />
  <img src="https://img.shields.io/badge/Python-Backend-3776AB?logo=python" />
  <img src="https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi" />
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql" />
  <img src="https://img.shields.io/badge/AWS-EC2-FF9900?logo=amazonaws" />
  <img src="https://img.shields.io/badge/Docker-Containerization-2496ED?logo=docker" />
  <img src="https://img.shields.io/badge/PyTorch-ML-EE4C2C?logo=pytorch" />
  <img src="https://img.shields.io/badge/Hugging%20Face-Transformers-FFD21E?logo=huggingface" />
  <img src="https://img.shields.io/badge/Qwen3-4B-purple" />
  <img src="https://img.shields.io/badge/Kaggle-GPU-20BEFF?logo=kaggle" />
</p>

## System Architecture

Atomica is designed using a distributed, multi-layer architecture. The frontend, application backend, database and AI inference engine operate as separate components and communicate through APIs.

```mermaid
flowchart TB
    U(["User"])

    subgraph L1["1. PRESENTATION LAYER"]
        FE["Next.js 16 + React + TypeScript"]
        TW["Tailwind CSS v4 + Framer Motion"]
        FE --- TW
        V["Vercel Deployment"]
    end

    subgraph L2["2. CLOUD & BACKEND LAYER"]
        DNS["DNS / Domain Routing"]
        C["Caddy Reverse Proxy + HTTPS"]
        API["FastAPI REST API"]
        EC2["AWS EC2 | Ubuntu 24.04 LTS"]
        DNS --> C
        C --> API
        API --- EC2
    end

    subgraph L3["3. DATA LAYER"]
        DB[("PostgreSQL + pgvector")]
        API <--> DB
    end

    subgraph L4["4. AI INFERENCE LAYER"]
        CF["Cloudflare Tunnel"]
        K["Kaggle GPU Environment"]
        T["Hugging Face Transformers"]
        PT["PyTorch + CUDA + BitsAndBytes"]
        Q["Qwen3-4B-Instruct-2507"]
        CF --> K
        K --> T
        T --> PT
        PT --> Q
    end

    U --> FE
    FE --> V
    V --> DNS
    API <-->|AI Inference Requests| CF

    subgraph L5["5. INFRASTRUCTURE MANAGEMENT"]
        IAM["AWS IAM"]
        SSM["AWS Systems Manager (SSM)"]
        SG["EC2 Security Groups"]
    end

    IAM -.-> EC2
    SSM -.-> EC2
    SG -.-> EC2
```

**Request lifecycle:** The frontend communicates with the AWS-hosted FastAPI backend over HTTPS. The backend manages application operations and database interactions. For AI requests, it communicates with the remote Kaggle inference server through a Cloudflare Tunnel. The Qwen model generates the response, which travels back through the backend to the frontend.

## Live Application

**Frontend Preview:** [Visit Atomica](https://atomica-lyart.vercel.app/)

Note: The AWS backend instance and Kaggle GPU inference environment
are currently paused due to cloud resource and compute-hour limitations.
Consequently, backend-dependent and AI features may not be available
in the live preview.

## Overview

Atomica is inspired by the principles of *Atomic Habits*, with the objective of making personal development more structured, measurable and interactive.

Instead of treating productivity as a collection of independent tasks, the platform brings together different aspects of everyday personal growth.

### Core Features

| Feature | Implementation |
|---|---|
| Aura AI Companion | Conversational AI powered by Qwen3-4B |
| Habit Management | Habit creation, completion and progress tracking |
| Energy Management | Energy-bar-based daily awareness |
| To-Do Management | Task creation and organization |
| Journal | Personal reflections and journal entries |
| Progress Tracking | Monitoring consistency and daily progress |
| Personalization | Context-aware application and AI interactions |

## Technology Stack

The following technologies form the application and deployment stack.

### Languages and Frontend

| Technology | Role |
|---|---|
| TypeScript | Type-safe frontend development |
| JavaScript | Application logic |
| Python | Backend and AI development |
| Next.js 16 | Full-stack React framework and frontend |
| React | Component-based interface |
| Tailwind CSS v4 | Responsive styling |
| Framer Motion | Interactive animations and transitions |
| pnpm | Package management |

### Backend and Database

| Technology | Role |
|---|---|
| FastAPI | Backend REST API |
| PostgreSQL | Persistent application database |
| pgvector | Vector data support |
| Python | Backend business logic |
| OpenAI-compatible API interface | Standardized communication with the LLM inference provider |

### AI and Machine Learning

| Technology | Role |
|---|---|
| Qwen3-4B-Instruct-2507 | Pretrained language model powering Aura |
| Hugging Face Transformers | Model loading and inference |
| PyTorch | Model execution |
| CUDA | GPU acceleration |
| BitsAndBytes | 4-bit quantization |
| Kaggle Notebooks | GPU-based inference environment |
| FastAPI | Remote model-serving endpoint |

### Cloud, Infrastructure and Deployment

| Technology | Role |
|---|---|
| Amazon EC2 | Backend server hosting |
| AWS IAM | Identity and access management |
| AWS Systems Manager | Secure instance administration |
| EC2 Security Groups | Network access control |
| Docker | Containerization |
| Docker Compose | Multi-service orchestration |
| Caddy | Reverse proxy and HTTPS |
| Vercel | Frontend deployment |
| Cloudflare Tunnel | Secure connectivity to remote AI inference |
| DuckDNS | Dynamic DNS configuration |
| Git and GitHub | Source control and repository management |

## Backend Infrastructure and AWS Deployment

The backend infrastructure is deployed on an AWS EC2 instance running Ubuntu 24.04 LTS.

Docker Compose manages the production services, separating application execution, database storage and reverse-proxy responsibilities.

**EC2 configuration**

| Configuration | Details |
|---|---|
| Instance type | t4g.medium |
| Cloud region | ap-south-1 (Mumbai) |
| Operating system | Ubuntu 24.04 LTS |
| Architecture | ARM64 |
| Deployment | Docker Compose |

**Containerized services**

| Service | Responsibility |
|---|---|
| FastAPI | Application endpoints and backend logic |
| PostgreSQL | Persistent data storage |
| Caddy | Reverse proxy and HTTPS handling |

AWS Systems Manager Session Manager is used for instance administration, with IAM-based permissions rather than direct SSH access.

The deployment separates infrastructure management from application-level operations and provides a foundation for maintaining and scaling backend services.

## AI Integration: Aura

Aura is the conversational intelligence layer of Atomica.

The application uses the pretrained `Qwen/Qwen3-4B-Instruct-2507` model, loaded in a separate Kaggle GPU environment using Hugging Face Transformers.

To accommodate GPU memory constraints, the model is configured with 4-bit quantization using BitsAndBytes.

**Inference pipeline**

```text
Atomica Frontend
       |
       v
AWS FastAPI Backend
       |
       v
Cloudflare Tunnel
       |
       v
Kaggle GPU Environment
       |
       v
Hugging Face Transformers
       |
       v
PyTorch + CUDA
       |
       v
Qwen3-4B (4-bit Quantization)
       |
       v
Generated AI Response
       |
       v
FastAPI Backend
       |
       v
Atomica Frontend
```

The inference environment is kept separate from the main backend infrastructure. This allows the model-serving environment to be independently configured without coupling the entire application to a particular inference provider.

## Development and Deployment

### Frontend

The frontend is developed using Next.js, React, TypeScript and Tailwind CSS, with Vercel used for deployment.

### Backend

The backend is developed using Python and FastAPI. PostgreSQL handles persistent application data, while Docker Compose coordinates the production services.

### AI Inference

The Qwen3-4B model is loaded in a Kaggle GPU notebook and exposed through a FastAPI inference server. The AWS-hosted backend communicates with this server through a Cloudflare Tunnel.

### Infrastructure Access

AWS Systems Manager provides administrative access to the EC2 instance. IAM permissions and security groups govern infrastructure access.

## Local Development

**Prerequisites**

- Node.js and pnpm
- Python 3.11+
- Docker and Docker Compose

**Clone the repository**

```bash
git clone https://github.com/YOUR_USERNAME/Atomica.git
cd Atomica
```

**Install frontend dependencies**

```bash
pnpm install
pnpm dev
```

**Start backend services**

Use the project's configured environment variables and Docker Compose production configuration:

```bash
docker compose -f src/backend/deploy/docker-compose.prod.yml up -d --build
```

Check the running containers:

```bash
docker compose -f src/backend/deploy/docker-compose.prod.yml ps
```

The AI inference environment is configured separately and requires its own GPU runtime and model dependencies.

## Engineering Considerations

Some of the key architectural decisions behind Atomica include:

- **Separation of concerns:** Frontend, backend, database and inference are maintained as distinct components.
- **Containerized deployment:** Docker Compose provides consistent service configuration and deployment.
- **Resource-efficient inference:** 4-bit quantization reduces the memory footprint of the language model.
- **Independent AI infrastructure:** Remote GPU inference avoids requiring a dedicated GPU instance for the main application.
- **Secure administration:** IAM and AWS Systems Manager provide controlled cloud access.
- **Provider abstraction:** The backend's OpenAI-compatible provider interface allows inference endpoints to be configured independently of application logic.

## Future Development

- Advanced personalization and conversational memory.
- Retrieval-augmented generation for richer contextual interactions.
- LoRA/QLoRA-based model adaptation.
- Behavioural analytics and personalized habit recommendations.
- More scalable GPU inference infrastructure.

<p align="center">
  <strong>Atomica | Build consistency. Make progress. Grow intentionally.</strong>
</p>

