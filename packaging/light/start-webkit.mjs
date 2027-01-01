// The standard launcher keeps its original storage origin and remote AI configuration.
// WebKit blocks port 4190 before navigation. Use a separate build for local play.
process.env.PORT = '4191';
process.env.HOST = '127.0.0.1';
process.env.PUBLIC_ORIGIN = 'http://127.0.0.1:4191';
console.log('WebKit 兼容入口 · 本机课程、辅助下棋与房间服务');
console.log('启动成功后打开 http://127.0.0.1:4191/#/route');
console.log('云端 AI 对弈和分析请打开 https://sma084545-pixel.github.io/weiqi/#/play/ai');
await import('./compat/dist-server/server.mjs');
