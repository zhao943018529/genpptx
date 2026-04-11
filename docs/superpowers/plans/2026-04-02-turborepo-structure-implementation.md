# Turborepo 工程结构实现计划

## 目标

根据设计文档 `2026-04-02-turborepo-structure-design.md` 搭建完整的 Turborepo monorepo 工程结构。

## 前置条件

- 设计文档已审查通过
- 当前项目目录为 `/Users/chengchengzhao/workspaces/x-space/genpptx`
- references 目录保持不变

## 实现步骤

### 1. 初始化根配置

**任务**: 创建根 package.json、turbo.json 和 pnpm-workspace.yaml

**文件**:
- `package.json`
- `turbo.json`
- `pnpm-workspace.yaml`

**验证**: 文件创建成功

### 2. 创建共享配置包

**任务**: 创建 packages/tsconfig 和 packages/eslint-config

**目录结构**:
```
packages/
├── tsconfig/
│   ├── base.json
│   ├── react.json
│   └── package.json
└── eslint-config/
    ├── index.js
    └── package.json
```

**验证**: 目录和文件创建成功

### 3. 创建核心库包

**任务**: 创建 packages/core 核心库骨架

**目录结构**:
```
packages/core/
├── src/
│   └── index.ts
├── package.json
└── tsconfig.json
```

**验证**: 目录和文件创建成功，tsc 编译通过

### 4. 创建 Playground 应用

**任务**: 创建 apps/playground React 应用

**目录结构**:
```
apps/playground/
├── src/
│   ├── App.tsx
│   └── main.tsx
├── public/
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

**验证**: 目录和文件创建成功

### 5. 安装依赖

**任务**: 安装所有依赖

**命令**: `pnpm install`

**验证**: node_modules 创建成功，无错误

### 6. 验证构建流程

**任务**: 验证 Turborepo 构建和开发流程

**命令**:
- `pnpm build` - 验证构建
- `pnpm dev` - 验证开发模式

**验证**: 
- core 库编译成功
- playground 启动成功

## 成功标准

- 所有目录和文件按设计创建
- 依赖安装成功
- `pnpm build` 无错误
- `pnpm dev` 可以启动 playground

