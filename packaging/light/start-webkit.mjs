import {fileURLToPath} from 'node:url';

// WebKit blocks 4190 before navigation. Keep both origins and their room stores separate.
process.env.PORT='4191';
process.env.HOST='127.0.0.1';
process.env.PUBLIC_ORIGIN='http://127.0.0.1:4191';
process.env.GO_CLUB_DATA_FILE??=fileURLToPath(new URL('./compat/runtime-data/rooms.json',import.meta.url));
console.log('WebKit 兼容入口 · 课程与房间在本机运行，AI 和自动分析连接云端。');
console.log('启动成功后打开 http://127.0.0.1:4191/#/route');
await import('./dist-server/server.mjs');
