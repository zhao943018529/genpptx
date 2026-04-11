# Turborepo 工程结构设计

## 概述

本文档定义了 genpptx 项目的 Turborepo monorepo 工程结构。该项目旨在提供一个将 HTML PPT 页面转换为 PPTX 文件的核心库，并配备一个 React playground 用于测试和演示。

## 项目目标

- 创建一个可维护的 monorepo 结构
- 提供核心转换库供外部项目使用
- 提供 playground 用于测试和演示功能
- 统一代码规范和 TypeScript 配置

## 技术栈

- **Monorepo 工具**: Turborepo
- **语言**: TypeScript
- **UI 框架**: React
- **构建工具**: Vite (playground), TypeScript (core library)
- **包管理器**: pnpm (推荐) 或 npm

## 目录结构

```
genpptx/
├── apps/
│   └── playground/                 # React + Vite playground 应用
│       ├── src/
│       ├── public/
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       └── vite.config.ts
├── packages/
│   ├── core/                       # 核心转换库
│   │   ├── src/
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── tsconfig/                   # 共享 TypeScript 配置
│   │   ├── base.json
│   │   ├── react.json
│   │   └── package.json
│   └── eslint-config/              # 共享 ESLint 配置
│       ├── index.js
│       └── package.json
├── references/                     # 参考实现（不参与构建）
│   ├── openxml/
│   └── editor-jsx/
├── turbo.json                      # Turborepo 配置
├── package.json                    # 根 package.json
├── pnpm-workspace.yaml             # pnpm workspace 配置
└── tsconfig.json                   # 根 TypeScript 配置
```

## 包详细设计

### 1. apps/playground

**用途**: 用于测试和演示核心库功能的 Web 应用

**功能**:
- 上传 HTML 文件并预览
- 提供示例模板
- 渲染 HTML 内容
- 导出 PPTX 文件

**依赖**:
- `@genpptx/core`
- React, React DOM
- Vite

**package.json**:
```json
{
  "name": "@genpptx/playground",
  "private": true,
  "dependencies": {
    "@genpptx/core": "workspace:*",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  },
  "devDependencies": {
    "@genpptx/tsconfig": "workspace:*",
    "@genpptx/eslint-config": "workspace:*",
    "@vitejs/plugin-react": "^4.3.0",
    "vite": "^5.0.0"
  }
}
```

### 2. packages/core

**用途**: 核心转换库，将 HTML PPT 转换为 PPTX 文件

**功能**:
- 解析 HTML 内容
- 转换为 PPTX 格式
- 提供 API 供外部调用

**package.json**:
```json
{
  "name": "@genpptx/core",
  "version": "0.1.0",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch"
  },
  "devDependencies": {
    "@genpptx/tsconfig": "workspace:*",
    "typescript": "^5.3.0"
  }
}
```

### 3. packages/tsconfig

**用途**: 共享 TypeScript 配置

**文件结构**:
- `base.json`: 基础配置
- `react.json`: React 项目配置

**package.json**:
```json
{
  "name": "@genpptx/tsconfig",
  "version": "0.1.0",
  "private": true
}
```

### 4. packages/eslint-config

**用途**: 共享 ESLint 配置

**package.json**:
```json
{
  "name": "@genpptx/eslint-config",
  "version": "0.1.0",
  "private": true,
  "main": "index.js",
  "dependencies": {
    "eslint": "^8.57.0"
  }
}
```

## 根配置文件

### turbo.json

```json
{
  "$schema": "https://turbo.build/schema.json",
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    },
    "lint": {},
    "type-check": {}
  }
}
```

### package.json (根)

```json
{
  "name": "genpptx",
  "private": true,
  "workspaces": [
    "apps/*",
    "packages/*"
  ],
  "scripts": {
    "build": "turbo run build",
    "dev": "turbo run dev",
    "lint": "turbo run lint"
  },
  "devDependencies": {
    "turbo": "^1.13.0"
  }
}
```

### pnpm-workspace.yaml

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

## 依赖关系

```
playground (app)
  └─> @genpptx/core (package)
      └─> @genpptx/tsconfig (package)
```

## 构建流程

1. **开发模式**: `pnpm dev`
   - 并行启动 core 的 watch 模式和 playground 的 dev server
   
2. **生产构建**: `pnpm build`
   - 先构建 core 库
   - 再构建 playground 应用

## 实现步骤

1. 初始化根 package.json 和 Turborepo 配置
2. 创建 packages/tsconfig 和 packages/eslint-config
3. 创建 packages/core 核心库骨架
4. 创建 apps/playground 应用骨架
5. 配置依赖关系和构建流程
6. 验证构建和开发流程

