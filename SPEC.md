# 幻想云盘 v3 · 需求清单（操作者提出，2026-11-27）

## A. 上传完善
| # | 需求 | 实现 |
|---|---|---|
| A1 | 文件夹整体上传保留结构 | 已有 `paths[]` + `ensureFolderPath`；v3 增强：文件夹拖入按 10MB 分片走断点通道 |
| A2 | 大文件分片 + 断点续传 | `POST /api/upload/init`（uid 生成，记录 size/mime/分片总数）→ `POST /api/upload/part`（10MB 分片，序号幂等，可乱序）→ `POST /api/upload/complete`（顺序拼接、size 校验、入库）；`GET /api/upload/status` 拉已收分片清单；网络断后重进自动从断点续传；分片落盘 `storage/parts/<uid>/` |
| A3 | 上传速度/进度实时 | 小窗逐片上报速度（B/s→MB/s）、ETA、暂停/继续/取消；XHR 逐分片 |
| A4 | 上传慢/易断（现状） | 现状 = multer 内存一次性整包（大文件 2GB 内存 + 单请求 30 分钟超时易断）；v3 改分片磁盘直写 + 每片独立短请求 → 根治 |
| A5 | 上传/下载显示：独立页 + 悬浮小窗 | 任务中心页（全部任务、速度、历史）+ 右下角悬浮小窗（当前任务，可收起） |

## B. 文件管理
| # | 需求 | 实现 |
|---|---|---|
| B1 | 多选复制 | `POST /api/files/copy {ids, target_parent}`（深拷贝目录，新 stored_name） |
| B2 | 多选移动 | 已有 batch move；v3 增强防环 |
| B3 | 多选打包下载 | 已有 /api/zip?ids=；v3 支持整树（parent 递归 + 相对路径） |
| B4 | 多选分享 | 批量建 share（循环）或整目录一条分享 |
| B5 | 收藏置顶 | starred 在列表排序第一（is_folder DESC, starred DESC, …）；侧栏「收藏」视图置顶 |
| B6 | 文件夹创建管理完善 | 已有；v3：文件树（侧栏抽屉，整棵树折叠/展开/搜索/右键新建/重命名/删除） |

## C. 预览
| # | 需求 | 实现 |
|---|---|---|
| C1 | 预览范围扩 | 图片/视频/音频/PDF/文本/代码/Markdown/JSON/CSV/ZIP 内容清单（浏览器解 ZIP 列条目）/Office（提示下载）；大图懒加载 |

## D. 自我增强
| # | 需求 | 实现 |
|---|---|---|
| D1 | 公网文件链接直接存入 | `POST /api/import {url, name, parent_id}` → 服务端抓取（10 分钟上限、500MB 上限）走入库；外链失败提示原因 |
| D2 | 图床 | 上传图片 → 生成公网直链 `https://zzhx.cc.cd/d/<token>?t=<key>`（token 随图片，key 按用户组防盗链强度）；选中图片 → 复制菜单：`<img>` / Markdown `![]()` / 纯链接 / 带宽高的 HTML / 自定义尺寸 |

## E. 身份组体系
| # | 需求 | 实现 |
|---|---|---|
| E1 | 细分权限 | 权限矩阵按组：存储配额 / 短存权限（TTL 上限）/ 单文件上限 / 并发上传 / 上传限速 / 下载限速 / 图床个数 / 分享个数 / 是否可管理用户 / 是否可看活动 |
| E2 | 预制 lv0–lv10 十档 | `roles` 表 11 档（lv0 访客 1GB / lv1 5GB / lv2 10GB / … / lv10 不限），users.tier 引用；组参数 JSON 存矩阵 |
| E3 | 兑换码提权 | 站长生成兑换码（绑定目标 tier、有效期、可用次数）→ 用户在设置页兑换 → tier 升级 |

## F. 站长工具
| # | 需求 | 实现 |
|---|---|---|
| F1 | 注册开关 | settings 表：register_open(bool) + register_invite_only(bool) + 邀请码 `invites` 表（码、创建者、可用次数、过期） |
| F2 | 新注册审核 | register_review(bool)：开则新账号 pending 状态，站长审批后激活 |
| F3 | 默认身份组 | register_default_tier（数字） |
| F4 | 静默清除 | cleanup_inactive_days：N 天未登录自动停用（disabled=1，保留数据；可配天数 0=关闭） |
| F5 | 开始页/登录布局 | login_layout：center / split（左半图）；login_image、logo 上传（静态文件 storage/branding） |
| F6 | 外观 | theme_default / radius(px) / 透明度 / 背景图 / 圆角 |
| F7 | 公告栏 | announcements 表（标题/正文/生效至），侧栏常驻 + 顶栏横幅 |
| F8 | 通知 | notifications（用户级：系统通知/审核结果/配额告警），侧栏铃铛 + 未读点 |
| F9 | 弹窗 | modal_notice（登录成功后弹一次） |
| F10 | 邀请码生成 | 站长批量生成（数量/次数/有效期） |
| F11 | 兑换码生成 | 站长批量（目标 tier/数量/有效期） |

## G. 分享结构一致
| # | 需求 | 实现 |
|---|---|---|
| G1 | 目录分享打开后文件名/结构与站内一致 | 公开页 `/s/:token` 渲染目录树（同站内列表样式，可进子目录下载，保留相对路径；文件直链 `?path=`） |

## H. 部署/运维（保持）
- gu systemd、nginx、LE 证书、cloudflared 备用、E2E 脚本全绿

## 验收
- api_e2e_v3.py：分片（断点）、复制、图床、URL 导入、邀请码/兑换码/注册/审核/静默、角色矩阵、公告通知 ≈ 29 断言
- browser_e2e_v3.py：大文件断点（模拟中断续传）、图床复制、URL 导入、文件树、站长工具、公开目录分享页 ≈ 12 断言

## I. v4（下载中心 / 身份组管理 / 信息页 / 并发上传 / 安全加固）
状态：全绿（浏览器 E2E 10/10），已部署 gu。

| # | 需求 | 实现 |
|---|---|---|
| A1 | 下载页面 + 历史下载 | `downloads` 表 + `/api/downloads`，独立「下载中心」页（当前任务/历史/位置标注/并发设置） |
| A2 | 下载位置选择 | File System Access API 选目录标注（浏览器沙箱，实际仍落下载目录） |
| B1 | 站长管理身份组 | `/api/roles/manage` 增改删（配额/限速/图床/分享/短存），lv0-10 不可删、有用户组禁删 |
| C1 | 整体布局兜底 | 侧栏 sticky+overflow-y-auto（用户卡恒可见）、长列表「加载更多」分页、z-index 三档 |
| D1 | 上传速度 + 并发队列 | 上传池 concurrency 可配（1-6）多任务并行，实时速度/分片/暂停/续传 |
| E1 | 侧栏信息 + 两兑换按钮 + 信息页 | 侧栏用户卡恒可见；设置「兑换升级/快速兑换」两按钮；「信息」页 微信/QQ 文字+二维码（站长工具可设） |
| F1 | 兑换码/邀请码 次数+过期 | 生成可选 max_use + expires_hours |
| I1 | 全站安全防护 | 全站 CSP/X-Content-Type-Options/X-Frame-Options/Referrer-Policy/Permissions-Policy + API 限流 + 路径穿越校验 |
| J1 | 防自动运行 | 危险 MIME/扩展名下载强制 attachment + application/octet-stream，禁 inline |

## 验收（v4）
- browser_e2e_v4.py：下载中心/身份组管理/信息页/并发上传/安全头/危险类型 attachment ≈ 10 断言

## K. v5（分享提取码内嵌+owner信息头 / 三方式失效 / 头像签名 / 站长消息 / 消息中心）
状态：全绿（浏览器 E2E 6/6 + API 冒烟），已部署 gu。

| # | 需求 | 实现 |
|---|---|---|
| S1 | 提取链接可选提取码 + 内嵌到链接自动填入 | 分享生成页「需要提取码」开关；链接 `?pwd=xxxx`；公开页读 `?pwd` 自动填入 |
| S2 | 打开先显示分享人信息页 | 公开页顶部 owner 头（头像/昵称/lv 等级/签名）+ 提取框，填对密码才渲染内容 |
| S3 | 分享三方式失效 | shares 加 `max_saves/save_count`（保存次数）+ `expires_at`（时间）+ `max_pwd_attempts/pwd_attempts`（提取码校验次数），`publicShare` 任一触顶即 410 |
| S4 | 分享连文件夹结构 | 沿用 v3 publicTree 递归 |
| P1 | 用户资料：头像/个性签名/基础信息 | users 加 `avatar/bio/real_name/website`；`/api/auth/avatar` 上传；设置页头像卡+资料字段 |
| M1 | 侧栏信息页发站长消息 | `messages` 表；信息页发框+我的消息列表（含站长回复）；站长工具「用户来信」收件箱+回复 |
| M2 | 每用户消息按钮（系统/站长/通知/提权） | 侧栏铃铛合并 notifications + messages 未读；「消息中心」页分系统通知 / 我给站长的消息两栏 |

## 验收（v5）
- browser_e2e_v5.py：消息按钮/资料字段/发站长消息/站长收件箱/分享 owner 信息头/提取码内嵌自动填 ≈ 6 断言
- API 冒烟：保存次数失效（第 2 次 410）/ 头像上传 / 资料 bio 全通
