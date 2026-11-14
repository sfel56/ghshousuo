# GitHub 仓库搜索器

基于 GitHub Public Search API 的静态网页仓库搜索工具，适合部署到 Cloudflare Pages、Vercel、Netlify 或任意静态托管平台。

## 功能

- 关键词搜索 GitHub 仓库
- 按语言、Star 数、Fork 数、最近更新排序
- 分页浏览结果
- 显示仓库描述、Topics、Star/Fork、语言、License、更新时间
- 深色主题、响应式布局、骨架屏加载动画
- 纯前端实现，无需后端

## 本地预览

任选一种方式启动静态服务器：

```bash
# 使用 Python
python3 -m http.server 8080

# 使用 Node.js (npx)
npx serve .
```

访问 http://localhost:8080

## 部署到 Cloudflare Pages

### 方式一：通过 Git 连接（推荐）

1. 将本仓库推送到 GitHub
2. 登录 Cloudflare Dashboard -> Pages -> Create a project
3. 选择 "Connect to Git"，选择对应仓库
4. 构建配置：
   - Framework preset: `None`
   - Build command: 留空
   - Build output directory: `/`（或留空，根目录即为输出目录）
5. 点击 "Save and Deploy"

### 方式二：使用 Wrangler CLI

```bash
npm install -g wrangler
wrangler pages deploy . --project-name github-search
```

### 方式三：直接上传

在 Cloudflare Pages 项目页面选择 "Direct Upload"，将 `index.html`、`style.css`、`script.js`、`_headers` 拖入上传区。

## 文件说明

| 文件 | 作用 |
|------|------|
| `index.html` | 页面结构 |
| `style.css` | 深色主题样式 |
| `script.js` | 调用 GitHub Search API 的逻辑 |
| `_headers` | Cloudflare Pages 的响应头与缓存配置 |

## 注意事项

- GitHub 公共搜索 API 未授权时限制为 10 次请求/分钟（按 IP 计），高频使用建议在 GitHub 申请 Personal Access Token 并通过 `Authorization` 头携带
- 搜索结果最多返回前 1000 条（GitHub API 限制）
- 本项目仅使用客户端 JavaScript，不涉及服务端代码
