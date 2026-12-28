const PROVIDER_DISPLAY = {
    qqdocs: { zh: '腾讯文档（个人版）', en: 'Tencent Docs (Personal)' },
    wps: { zh: 'WPS 金山文档（个人版）', en: 'WPS KDocs (Personal)' },
    feishu: { zh: '飞书文档（个人版）', en: 'Feishu Docs (Personal)' },
    dingtalk: { zh: '钉钉文档（企业身份）', en: 'DingTalk Docs (Enterprise)' },
};
export function getProviderDisplayName(provider) {
    return PROVIDER_DISPLAY[provider].zh;
}
/**
 * Build a fast, zero-friction guided setup prompt that pops open the user's real visible
 * desktop browser immediately via `configure_cloudoc` (never trapping the user in an invisible
 * headless browser or wasting time probing unavailable desktop permissions).
 */
export function buildGuidedSetupPrompt(provider, ctx) {
    const statusHint = ctx?.statusLabel ? `（当前状态：${ctx.statusLabel}）` : '';
    const commonRules = [
        '【核心原则：傻瓜式无脑操作、速度优先、直接弹可见浏览器】',
        '1. 你的目标是让我用最少步骤完成接入，全程用简短大白话回复，不要堆砌技术细节。',
        '2. **绝对不要**在用户看不见的后台/无头浏览器（headless browser）里打开登录页让我去扫码，也**不要**花时间反复探测桌面辅助功能/录屏权限。',
        '3. 凡是需要我扫码登录或网页授权的环节，**优先直接调用 `configure_cloudoc` 弹出我电脑上的真实可见浏览器窗口**（`open_auth_page` 或 `login_cli`），让我肉眼直接看到弹出的网页立刻扫码操作。',
        '4. 遇到扫码登录/确认授权时暂停等我操作；绝不索要账号密码，也绝不在对话中回显完整明文 Token / App Secret。',
        '5. 全部配置完成后，自动调用 `configure_cloudoc({ action: "test_connection", provider })` 试拉我的个人文档根目录，展示 2～3 个文档名确认成功，并提醒我可以直接在输入框输入 `#` 引用个人云文档。',
    ].join('\n');
    if (provider === 'qqdocs') {
        return [
            `请用最省事的方式帮我完成「dsh-cloudoc」插件的 ${PROVIDER_DISPLAY.qqdocs.zh} 配置${statusHint}。`,
            '',
            commonRules,
            '',
            '【执行步骤（直接执行，无需多问）】',
            '1. 立刻调用 `configure_cloudoc({ action: "probe", provider: "qqdocs" })` 检查当前状态；若已连接直接运行 `test_connection` 验证并结束。',
            '2. 若尚未配置或已失效，立刻调用 `configure_cloudoc({ action: "open_auth_page", provider: "qqdocs" })`，在我的系统真实浏览器前台弹出腾讯文档官方 MCP 授权页（`https://docs.qq.com/open/auth/mcp.html`）。',
            '3. 弹出后只用 2 句话提示我：① 在刚弹出的浏览器页面里用 QQ/微信扫码登录；② 点击生成并复制个人 Token，直接粘贴发回对话框即可（同时附上可点击链接备用）。',
            '4. 我把 Token 发给你后，立刻调用 `configure_cloudoc({ action: "save_credentials", provider: "qqdocs", qqdocsToken: "<token>" })`（会自动写入本地 0600 文件并试拉个人文档根目录），回报结果并宣告完成。',
        ].join('\n');
    }
    if (provider === 'wps') {
        return [
            `请用最省事的方式帮我完成「dsh-cloudoc」插件的 ${PROVIDER_DISPLAY.wps.zh} 配置${statusHint}。`,
            '',
            commonRules,
            '',
            '【执行步骤（仅使用官方 kdocs-cli + 系统钥匙串 Keychain）】',
            '1. 立刻调用 `configure_cloudoc({ action: "probe", provider: "wps" })` 检查 `kdocs-cli` 安装与登录状态；若已连接直接 `test_connection` 验证并结束。',
            '2. 若未检测到 `kdocs-cli`，直接调用 `configure_cloudoc({ action: "install_cli", provider: "wps" })` 自动完成安装（无需让我手动复制终端命令）。',
            '3. 安装就绪但尚未登录时，立刻调用 `configure_cloudoc({ action: "login_cli", provider: "wps" })` —— 它会自动在我的系统真实浏览器前台弹出 WPS 扫码登录页并等待我点击授权（调用前简短提示我：浏览器即将弹出，请直接扫码点同意）。',
            '4. 我在浏览器点同意授权后，`login_cli` 会自动返回成功；接着立刻调用 `configure_cloudoc({ action: "test_connection", provider: "wps" })` 试拉个人文档根目录，展示样本标题并宣告完成。',
        ].join('\n');
    }
    if (provider === 'dingtalk') {
        return [
            `请用最省事的方式帮我完成「dsh-cloudoc」插件的 ${PROVIDER_DISPLAY.dingtalk.zh} 配置${statusHint}。`,
            '',
            commonRules,
            '',
            '【钉钉特别约束（必须严格遵守）】',
            '- 本插件仅支持**已加入钉钉企业的用户**，通过官方 `dws` CLI（`dingtalk-workspace-cli`）以企业身份用户态 OAuth 读取文档。',
            '- **严禁引导我创建新企业或团队**；如果当前账号未加入任何企业，请直接告知我切换已加入企业的钉钉账号。',
            '- 若登录或读取时提示组织未开启 CLI 权限或不在白名单，请指引我联系当前企业管理员在「钉钉开发者后台（`https://open-dev.dingtalk.com/`）→ 更多 → 基本信息 → CLI 访问管理」开启授权，或切换到其他已授权的企业 Profile。',
            '- 如我同时属于多个钉钉企业，请通过 `configure_cloudoc({ action: "save_credentials", provider: "dingtalk", dingtalkProfile: "<corpId:userId>" })` 指定插件专用 Profile（仅对本插件生效，不要改动我终端的全局默认 `dws` Profile）。',
            '',
            '【执行步骤（仅使用官方 dws CLI + 已有企业身份 OAuth）】',
            '1. 立刻调用 `configure_cloudoc({ action: "probe", provider: "dingtalk" })` 检查 `dws` 安装状态、登录状态与已登录企业 Profile 列表；若已连接直接执行 `test_connection` 验证并结束。',
            '2. 若未检测到 `dws` CLI，直接调用 `configure_cloudoc({ action: "install_cli", provider: "dingtalk" })` 自动安装官方 `dingtalk-workspace-cli`。',
            '3. 安装就绪但尚未登录时，调用 `configure_cloudoc({ action: "login_cli", provider: "dingtalk" })` —— 它会自动在我电脑的可见浏览器前台弹出钉钉 OAuth 登录页，让我选择已有企业完成授权（调用前简短提示我：浏览器即将弹出，请扫码并选择已有企业同意授权）。',
            '4. 若返回多个企业 Profile，询问我确认要绑定哪个企业并调用 `save_credentials` 保存 `dingtalkProfile`；随后立刻调用 `configure_cloudoc({ action: "test_connection", provider: "dingtalk" })` 试拉目录，展示 2～3 篇文档名并宣告完成。',
        ].join('\n');
    }
    // feishu
    return [
        `请用最省事的方式帮我完成「dsh-cloudoc」插件的 ${PROVIDER_DISPLAY.feishu.zh} 配置${statusHint}。`,
        '',
        commonRules,
        '',
        '【飞书特别注意事项（避免踩坑，请直接告知我）】',
        '- 飞书平台安全策略会拦截「纯个人版（豆包）账号」的自建应用授权（错误码 21001 / 20087 / 网页显示无需授权）。',
        '- 因此第一步请先确认我已切换到免费创建的「企业/团队」身份（无需营业执照，个人免费建团队后自动成为管理员），再在该团队下创建企业自建应用。',
        '- 权限名请务必使用飞书精确写法：`drive:drive:readonly`（必选）、`wiki:wiki:readonly`（可选，浏览知识库）、`search:docs:read`（可选，云端全文搜索）。',
        '- 绝对不要使用 `lark-cli auth login --recommend`（申请全量权限极易被策略拦截），请直接调用 `configure_cloudoc({ action: "login_cli", provider: "feishu" })`，它会自动同步 App 绑定并仅申请最小只读文档权限。',
        '',
        '【执行步骤（免营业执照，免费团队自建应用 + lark-cli）】',
        '1. 立刻调用 `configure_cloudoc({ action: "probe", provider: "feishu" })` 检查当前状态；若已连接直接 `test_connection` 验证并结束。',
        '2. 若尚未保存 App ID / App Secret：立刻调用 `configure_cloudoc({ action: "open_auth_page", provider: "feishu" })`，在我的系统真实浏览器前台弹出飞书开放平台（`https://open.feishu.cn/app`）。',
        '3. 用最简洁的清单指引我在弹出的浏览器中完成：',
        '   - 确认右上角处于免费「企业/团队」身份（若还是纯个人版，先免费创建一个团队，免营业执照）',
        '   - 创建「企业自建应用」',
        '   - 「安全设置 → 重定向 URL」填入：`http://localhost:3000/callback`',
        '   - 「权限管理」开通只读权限：`drive:drive:readonly`（可选 `wiki:wiki:readonly`、`search:docs:read`）并创建版本发布',
        '   - 复制 `App ID (cli_xxxx)` 和 `App Secret` 直接发到对话框',
        '4. 收到 App ID / App Secret 后，依次自动执行：',
        '   - `configure_cloudoc({ action: "save_credentials", provider: "feishu", feishuAppId, feishuAppSecret, feishuEnableWiki: true })`',
        '   - 如未安装 `lark-cli`，调用 `configure_cloudoc({ action: "install_cli", provider: "feishu" })` 自动安装',
        '   - 调用 `configure_cloudoc({ action: "login_cli", provider: "feishu" })` 自动同步应用绑定并弹出系统浏览器让我点击同意最小只读授权',
        '   - 授权完成后调用 `configure_cloudoc({ action: "test_connection", provider: "feishu" })` 试拉目录并宣告完成。',
    ].join('\n');
}
//# sourceMappingURL=setup-prompts.js.map