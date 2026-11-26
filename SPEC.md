# 幻想云盘 · 重构规格（轻奢版 v2）

## 一、设计语言（Light Luxury / 轻奢）
| Token | 值 | 用途 |
|---|---|---|
| `--ivory` | `#F7F4EF` | 页面底色（象牙白） |
| `--surface` | `#FFFFFF` | 卡片/面板 |
| `--ink` | `#1C1B19` | 主文字 |
| `--muted` | `#8A857C` | 次级文字 |
| `--hair` | `rgba(28,27,25,0.10)` | 1px 分隔线 |
| `--brass` | `#B08D57` | 唯一强调色（黄铜） |
| `--brass-deep` | `#8C6B3F` | 按压态/深色文字 |
| `--danger` | `#A8443A` | 危险操作（赭红，非纯红） |
| Display 字体 | `"Noto Serif SC", "Songti SC", Georgia, serif` | 标题、品牌 |
| Body 字体 | `"Inter", "PingFang SC", "Microsoft YaHei", system-ui` | 正文 |
| Mono | `ui-monospace, "SF Mono", Consolas` | 数值、文件名、代码 |
| 圆角 | 2px（近直角，克制） | 全局 |
| 阴影 | `0 1px 2px rgba(28,27,25,.04), 0 8px 24px -16px rgba(28,27,25,.18)` | 浮层 |
| 动效 | 120–200ms ease-out；卡片 hover 上浮 2px；图片 hover 放大 1.02 | 统一节奏 |

规则：单一强调色、单一按钮体系、发丝线分隔、大量留白、字号层级 5 级（28/16/14/12/11）、全站左缘对齐。

## 二、功能矩阵（26 项）
| # | 功能 | 说明 |
|---|---|---|
| 1 | 点击上传 | 选择文件/多选 |
| 2 | 拖拽上传 | 全屏拖拽层 + 放置即传 |
| 3 | 文件夹拖入上传 | 保留相对路径，自动建目录 |
| 4 | 上传队列 | 单文件进度 / 总进度 / 失败重试 / 取消 |
| 5 | 文件夹 | 新建 / 重命名 / 删除（级联） |
| 6 | 面包屑导航 | 根 › 目录 › 子目录 |
| 7 | 移动 | 移动到指定目录（含根） |
| 8 | 多选 | 单击、Shift 区间、全选、框选 |
| 9 | 批量操作 | 删除 / 移动 / 收藏 / 下载 ZIP |
| 10 | 列表 / 网格双视图 | 偏好持久化 |
| 11 | 预览 | 图片 / 视频 / 音频 / PDF / 文本 / 代码 / 未知 |
| 12 | 预览翻页 | ← → 键切换，Esc 关闭 |
| 13 | 搜索 | 文件名，防抖 250ms |
| 14 | 排序 | 名称/大小/时间/类型 × 升降序 |
| 15 | 类型筛选 | 图片/文档/视频/音频/其他 |
| 16 | 收藏 | 星标 + 收藏视图 |
| 17 | 回收站 | 软删除 / 还原 / 彻底删除 / 清空 |
| 18 | 分享链接 | Token + 可选有效期 + 可选密码 + 公开页 |
| 19 | 短存区 TTL | 1h/1d/7d/30d + 到期列 + 续期 |
| 20 | 存储仪表 | 已用/配额、文件数、类型分布 |
| 21 | 用户管理 | 管理员：新建/禁用/重置密码/删除/角色 |
| 22 | 个人设置 | 改密码、改昵称 |
| 23 | 活动日志 | 最近 50 条操作 |
| 24 | 键盘快捷键 | `/` 搜索、Ctrl+A 全选、Del 删除、Esc 关闭、Enter 预览 |
| 25 | 主题切换 | 象牙白 / 墨夜（同结构换 token） |
| 26 | 通知 | Toast + 危险操作二次确认 |

## 三、接口（REST）
```text
POST   /api/auth/login            {email,password}
GET    /api/auth/me
PATCH  /api/auth/profile          {display_name?,password?,old_password?}
GET    /api/stats                 配额/用量/类型分布/回收站数
GET    /api/files                 ?parent&zone&q&sort&dir&type&starred&trash&page&limit
POST   /api/files                 multipart: files[], zone, ttl, parent_id, paths[]
PATCH  /api/files/:id             {name?,parent_id?,starred?,extend_ttl?}
DELETE /api/files/:id             ?hard=1
POST   /api/files/batch           {ids[], op:delete|restore|purge|move|star|unstar, parent_id?}
GET    /api/files/:id/download    ?inline=1
GET    /api/zip                   ?ids=&parent=
POST   /api/folders               {name,parent_id,zone,ttl}
GET    /api/folders/tree
POST   /api/shares                {target_id,expires_hours?,password?}
GET    /api/shares
DELETE /api/shares/:id
GET    /api/public/:token         分享元信息（无需登录）
GET    /api/public/:token/download?file=
GET    /api/activity
GET    /api/users                 管理员
POST   /api/users
PATCH  /api/users/:id
DELETE /api/users/:id
GET    /api/health
```

## 四、数据库变更
```sql
files  + parent_id INTEGER, mime TEXT, starred INTEGER DEFAULT 0,
         deleted_at TEXT, kind TEXT, rel_path TEXT
users  + display_name TEXT, disabled INTEGER DEFAULT 0, quota_bytes INTEGER
新表    shares(id, token, user_id, target_id, is_folder, password_hash, expires_at, created_at)
        activity(id, user_id, action, target, meta, created_at)
```

## 五、验收
- `api_e2e.py`：30+ 断言覆盖全部接口
- `browser_e2e.py`：Playwright 真浏览器，登录→建目录→上传→预览→多选→移动→收藏→分享→回收站→用户管理
- 1440 / 1024 / 390 三档截图核对
