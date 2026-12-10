import {afterEach,describe,expect,it,vi} from 'vitest';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import WebSocket from 'ws';
import {createOnlineServer} from '../../server/http';
import {fileRoomRepository,type RoomRepository} from '../../server/rooms';
import {compactGame,readClientMessage,replayOnlineGame,type PublicRoom,type ServerMessage} from '../../src/features/online-game/protocol';
import {continuationPoint,replayContinuation} from '../../src/features/online-game/continuation';
import {rulesEngine} from '../../src/core/rules';
import {game,place} from '../t01/helpers';

let sequence=0;
const disposals:(()=>Promise<unknown>)[]=[];
afterEach(async()=>{for(const dispose of disposals.reverse())await dispose();disposals.length=0;});
async function setup(repository?:RoomRepository,filename?:string){
  const dir=await mkdtemp(join(tmpdir(),'go-online-test-'));disposals.push(()=>rm(dir,{recursive:true,force:true}));
  const repo=repository??fileRoomRepository(filename??join(dir,'rooms.json'));
  const app=await createOnlineServer({distDir:dir,repository:repo}),port=await app.listen(0);disposals.push(()=>app.close());
  return {app,url:`http://127.0.0.1:${port}`,file:filename??join(dir,'rooms.json'),repo};
}
async function peer(url:string){
  const socket=new WebSocket(url.replace('http:','ws:')+'/api/online/ws',{origin:url}),messages:ServerMessage[]=[],waiters:{test:(message:ServerMessage)=>boolean;resolve:(message:ServerMessage)=>void}[]=[];
  let room:PublicRoom|null=null;
  socket.on('error',()=>{});
  socket.on('message',data=>{const message=JSON.parse(data.toString()) as ServerMessage;if('room' in message&&message.room)room=message.room;const i=waiters.findIndex(waiter=>waiter.test(message));if(i>=0)waiters.splice(i,1)[0].resolve(message);else messages.push(message);});
  const wait=(test:(message:ServerMessage)=>boolean):Promise<any>=>{const i=messages.findIndex(test);if(i>=0)return Promise.resolve(messages.splice(i,1)[0]);return new Promise((accept,reject)=>{const timer=setTimeout(()=>reject(Error('Expected server packet did not arrive')),10000);waiters.push({test,resolve:message=>{clearTimeout(timer);accept(message);}});});};
  const send=(intent:Record<string,unknown>)=>{const requestId=`test-${++sequence}`;socket.send(JSON.stringify({protocolVersion:1,requestId,...intent}));return requestId;};
  const request=async(intent:Record<string,unknown>)=>{const id=send(intent);return wait(message=>'requestId' in message&&message.requestId===id);};
  const act=(action:Record<string,unknown>)=>request({type:'act',version:room!.revision,action});
  await wait(message=>message.type==='hello');disposals.push(async()=>{socket.terminate();});
  return {socket,wait,send,request,act,get room(){return room!;}};
}
async function pair(url:string,komi=0){const black=await peer(url),created=await black.request({type:'create',nickname:'TEST 黑',size:5,komi});expect(created.type).toBe('joined');const white=await peer(url),joined=await white.request({type:'join',nickname:'TEST 白',code:created.room.code});expect(joined.type).toBe('joined');await black.wait(message=>message.type==='state'&&message.room.players.W?.connected===true);return {black,white,blackSeat:created.membership,whiteSeat:joined.membership,code:created.room.code};}
const point=(row:number,col:number)=>({type:'place',at:{row,col}});

it('opens a private continuation only after both original seats confirm, preserves ko and retains the original result after restart',async()=>{
  const {url,file}=await setup(),{black,white,code,blackSeat,whiteSeat}=await pair(url,1.5);
  const outsiders=await peer(url);
  const offerMessage={type:'continuation-offer',version:black.room.revision,point:{step:9,tail:''}};
  expect((await outsiders.request(offerMessage)).code).toBe('NOT_IN_ROOM');
  await black.request({type:'enable-continuation'});
  expect((await black.request(offerMessage)).code).toBe('CONTINUATION_NEEDS_FINISHED');
  for(const [index,[row,col]] of [[0,1],[1,1],[1,0],[0,2],[2,1],[2,2],[4,4],[1,3],[1,2]].entries()){
    const player=index%2===0?black:white,other=player===black?white:black;
    expect((await player.act(point(row,col))).type).toBe('state');
    await other.wait(message=>message.type==='state'&&message.room.record.events.length===index+1);
  }
  await white.act({type:'resign'});
  await black.wait(message=>message.type==='state'&&message.room.record.events.length===10);
  const original=black.room.record,revision=black.room.revision;
  const offerAt=(step:number,tail='')=>black.request({type:'continuation-offer',version:revision,point:{step,tail}});
  expect((await offerAt(9)).code).toBe('CONTINUATION_PEER_UNAVAILABLE');
  await white.request({type:'enable-continuation'});
  expect((await offerAt(9,'bb')).code).toBe('CONTINUATION_BAD_POINT');
  expect((await offerAt(11)).code).toBe('CONTINUATION_BAD_POINT');
  const first=(await offerAt(9)).continuation.offer;
  expect(first).toMatchObject({by:'B',hand:9,point:{step:9,tail:''}});
  await white.wait(message=>message.type==='continuation-state'&&message.continuation.offer?.id===first.id);
  expect((await black.request({type:'continuation-answer',id:first.id,accept:true})).code).toBe('CONTINUATION_WRONG_SEAT');
  expect((await black.request({type:'continuation-enter',id:first.id})).code).toBe('CONTINUATION_UNAVAILABLE');
  expect((await white.request({type:'continuation-answer',id:first.id,accept:false})).continuation.ready).toEqual([]);
  expect((await white.request({type:'continuation-answer',id:first.id,accept:true})).code).toBe('CONTINUATION_UNAVAILABLE');
  const pending=(await offerAt(9)).continuation.offer;
  const accepted=await white.request({type:'continuation-answer',id:pending.id,accept:true});
  expect(accepted.continuation).toMatchObject({offer:null,ready:[{id:pending.id,sourceCode:code,hand:9,toPlay:'W',floor:9}]});
  expect((await white.request({type:'continuation-answer',id:pending.id,accept:true})).code).toBe('CONTINUATION_UNAVAILABLE');
  const target=accepted.continuation.ready[0].code;
  expect(target).not.toBe(code);
  expect((await outsiders.request({type:'join',nickname:'TEST 访客',code:target})).code).toBe('ROOM_FULL');
  const joinedBlack=await black.request({type:'continuation-enter',id:pending.id});
  const joinedWhite=await white.request({type:'continuation-enter',id:pending.id});
  await black.wait(message=>message.type==='state'&&message.room.code===target&&Boolean(message.room.players.W?.connected));
  expect(joinedBlack.membership).toMatchObject({code:target,color:'B'});
  expect(joinedWhite.membership).toMatchObject({code:target,color:'W'});
  expect(joinedWhite.membership.token).not.toBe(whiteSeat.token);
  expect(replayOnlineGame(white.room.record)).toMatchObject({phase:'playing',toPlay:'W',komi:1.5,captures:{B:1,W:0}});
  expect((await white.act({type:'request-undo'})).code).toBe('CONTINUATION_UNDO_FLOOR');
  expect((await white.act(point(1,1))).code).toBe('SUPERKO');
  expect((await white.act(point(3,4))).type).toBe('state');
  await black.wait(message=>message.type==='state'&&message.room.code===target&&message.room.record.events.length===10);
  expect((await black.act(point(4,3))).type).toBe('state');
  await white.wait(message=>message.type==='state'&&message.room.code===target&&message.room.record.events.length===11);
  expect((await white.act(point(1,1))).type).toBe('state');
  const returned=await black.request({type:'continuation-return',token:blackSeat.token});
  expect(returned.room.record).toEqual(original);
  expect(returned.room.revision).toBe(revision);
  expect(replayOnlineGame(returned.room.record).result).toMatchObject({reason:'resign',winner:'B'});
  const disk=await readFile(file,'utf8');
  expect(disk).not.toContain(joinedWhite.membership.token);
  expect(disk).not.toContain(blackSeat.token);
  const restarted=await setup(undefined,file),newOriginalSeat=await peer(restarted.url);
  expect((await newOriginalSeat.request({type:'resume',code,token: blackSeat.token})).room.record).toEqual(original);
  const restored=(await newOriginalSeat.request({type:'enable-continuation'})).continuation;
  expect(restored.ready[0].code).toBe(target);
  expect((await newOriginalSeat.request({type:'continuation-enter',id:pending.id})).room.record.events).toHaveLength(12);
},20000);

it('replays a review variation from the common original prefix and reopens scored endings without changing the source',()=>{
  const state=place(place(game(5),0,0),1,1),fork=place(state,3,3),source=place(state,2,2);
  const point=continuationPoint(source,fork);
  expect(point).toEqual({step:2,tail:'dd'});
  const chosen=replayContinuation(source,point);
  expect(chosen?.board).toEqual(fork.board);
  expect(chosen?.history).toEqual(fork.history);
  expect(replayContinuation(source,{step:3,tail:'cc'})).toBeNull();
  const initial=game(5);
  const pass1=rulesEngine.applyPass(initial,'B');
  if(!pass1.ok)throw Error(pass1.error.code);
  const pass2=rulesEngine.applyPass(pass1.value.nextState,'W');
  if(!pass2.ok)throw Error(pass2.error.code);
  const neutralPoints=initial.board.flatMap((line,row)=>line.map((_,col)=>({row,col})));
  const scored=rulesEngine.confirmScore(pass2.value.nextState,{deadStones:[],neutralPoints,confirmedBy:['B','W']});
  if(!scored.ok)throw Error(scored.error.code);
  const resumed=replayContinuation(scored.value,{step:3,tail:''});
  expect(resumed).toMatchObject({phase:'playing',toPlay:'B',consecutivePasses:0,board:scored.value.board,history:scored.value.history});
  expect(resumed?.moves.at(-1)?.type).toBe('resume');
  expect(scored.value.phase).toBe('finished');
});

describe('online protocol and independent replay',()=>{
  it('rejects extra board/color claims and unknown versions before handling',()=>{
    for(const packet of [{protocolVersion:2,type:'sync',requestId:'x'},{protocolVersion:1,type:'act',requestId:'x',version:1,action:{type:'place',at:{row:0,col:0},color:'W'}},{protocolVersion:1,type:'create',requestId:'x',nickname:'x',size:7,komi:0}])expect(()=>readClientMessage(packet)).toThrow();
  });
  it('replays captures and undo branches; external declared winner/counters do not become facts',()=>{
    const initial=game(5),one=place(initial,1,0),two=place(one,0,0),three=place(two,0,1);
    const first=replayOnlineGame(compactGame(one));const final=replayOnlineGame({...compactGame(three),winner:'W',captures:{B:900,W:900}},first);
    expect(final.board[0][0]).toBeNull();expect(final.captures).toEqual({B:1,W:0});expect(final.result).toBeNull();
    const back=replayOnlineGame(compactGame(two),final);expect(back.board[0][0]).toBe('W');expect(back.captures.B).toBe(0);
    const branch=replayOnlineGame(compactGame(place(two,4,4)),back);expect(branch.board[0][1]).toBeNull();expect(branch.board[4][4]).toBe('B');expect(branch.redoStack).toHaveLength(0);
    expect(()=>replayOnlineGame({...compactGame(initial),events:[{type:'place',color:'W',at:{row:0,col:0}}]})).toThrow();
  });
});

it('two seats alternate, capture once, reject suicide/wrong role/stale/duplicate packets, and keep a third party out',async()=>{
  const {url,file}=await setup(),{black,white,blackSeat,whiteSeat,code}=await pair(url);
  expect((await white.act(point(0,0))).code).toBe('NOT_YOUR_TURN');
  expect((await black.act(point(1,0))).type).toBe('state');await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);
  await white.act(point(0,0));await black.wait(message=>message.type==='state'&&message.room.record.events.length===2);
  const before=black.room.revision,id=black.send({type:'act',version:before,action:point(0,1)});const captured=await black.wait(message=>'requestId' in message&&message.requestId===id);await white.wait(message=>message.type==='state'&&message.room.record.events.length===3);
  const state=replayOnlineGame(captured.room.record);expect(state.captures.B).toBe(1);expect(state.board[0][0]).toBeNull();expect(state.phase).toBe('playing');
  black.socket.send(JSON.stringify({protocolVersion:1,type:'act',requestId:id,version:before,action:point(0,1)}));const duplicate=await black.wait(message=>'requestId' in message&&message.requestId===id);expect(duplicate.room.revision).toBe(captured.room.revision);expect(duplicate.room.record.events).toHaveLength(3);
  expect((await white.act(point(0,0))).code).toBe('SUICIDE');expect((await black.act(point(4,4))).code).toBe('NOT_YOUR_TURN');
  expect((await white.request({type:'act',version:before,action:point(4,4)})).code).toBe('STALE_STATE');
  const outsider=await peer(url);const denied=await outsider.request({type:'join',nickname:'TEST 第三人',code});expect(denied.code).toBe('ROOM_FULL');expect(denied.room).toBeUndefined();
  expect((await outsider.request({type:'resume',code,token:'x'.repeat(43)})).code).toBe('ROOM_AUTH_FAILED');
  const saved=await readFile(file,'utf8');expect(saved).not.toContain(blackSeat.token);expect(saved).not.toContain(whiteSeat.token);expect(saved).toContain('tokenHash');
},60000);

it('mutual undo preserves refusal, blocks intervening play, restores captured stones and branches cleanly',async()=>{
  const {url}=await setup(),{black,white}=await pair(url);
  await black.act(point(1,0));await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);await white.act(point(0,0));await black.wait(message=>message.type==='state'&&message.room.record.events.length===2);await black.act(point(0,1));await white.wait(message=>message.type==='state'&&message.room.record.events.length===3);
  await black.act({type:'request-undo'});await white.wait(message=>message.type==='state'&&message.room.undoRequest!==null);expect((await white.act(point(4,4))).code).toBe('UNDO_PENDING');
  await white.act({type:'reject-undo'});await black.wait(message=>message.type==='state'&&message.room.undoRequest===null&&message.room.record.events.length===3);expect(replayOnlineGame(black.room.record).board[0][0]).toBeNull();
  await white.act({type:'request-undo'});await black.wait(message=>message.type==='state'&&message.room.undoRequest!==null);await black.act({type:'confirm-undo'});await white.wait(message=>message.type==='state'&&message.room.undoRequest?.confirmations.length===1);await white.act({type:'confirm-undo'});await black.wait(message=>message.type==='state'&&message.room.record.events.length===2&&message.room.undoRequest===null);
  const restored=replayOnlineGame(black.room.record);expect(restored.board[0][0]).toBe('W');expect(restored.toPlay).toBe('B');expect(restored.captures.B).toBe(0);
  await black.act(point(4,4));const branch=replayOnlineGame(black.room.record);expect(branch.board[0][1]).toBeNull();expect(branch.board[4][4]).toBe('B');expect(branch.redoStack).toHaveLength(0);
},60000);

it('two passes, changed dead marks, ordered role confirmations and dispute restoration use the shared full-game model',async()=>{
  const {url}=await setup(),{black,white}=await pair(url);
  await black.act(point(0,0));await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);await white.act(point(4,4));await black.wait(message=>message.type==='state'&&message.room.record.events.length===2);
  await black.act({type:'pass'});await white.wait(message=>message.type==='state'&&message.room.record.events.length===3);await white.act({type:'pass'});await black.wait(message=>message.type==='state'&&message.room.record.events.length===4);
  expect(replayOnlineGame(black.room.record).phase).toBe('scoring');expect((await white.act({type:'confirm-score'})).code).toBe('SCORE_CONFIRMATION_ORDER');
  await black.act({type:'confirm-score'});await white.wait(message=>message.type==='state'&&message.room.scoring.confirmedBy.length===1);await white.act({type:'toggle-dead',at:{row:0,col:0}});await black.wait(message=>message.type==='state'&&message.room.scoring.deadStones.length===1);expect(black.room.scoring.confirmedBy).toEqual([]);
  await white.act({type:'resume-play'});await black.wait(message=>message.type==='state'&&message.room.record.events.length===5);const resumed=replayOnlineGame(black.room.record);expect(resumed.phase).toBe('playing');expect(resumed.consecutivePasses).toBe(0);expect(resumed.history.layouts).toHaveLength(3);expect(resumed.board[0][0]).toBe('B');
  await black.act({type:'pass'});await white.wait(message=>message.type==='state'&&message.room.record.events.length===6);await white.act({type:'pass'});await black.wait(message=>message.type==='state'&&message.room.record.events.length===7);
  await black.act({type:'toggle-dead',at:{row:0,col:0}});await white.wait(message=>message.type==='state'&&message.room.scoring.deadStones.length===1);await black.act({type:'confirm-score'});await white.wait(message=>message.type==='state'&&message.room.scoring.confirmedBy.length===1);await white.act({type:'confirm-score'});await black.wait(message=>message.type==='state'&&message.room.record.events.length===8);
  const final=replayOnlineGame(black.room.record);expect(final.result?.reason).toBe('area');if(final.result?.reason==='area')expect(final.result.score).toMatchObject({blackTotal:0,whiteTotal:25,winner:'W'});expect(final.board[0][0]).toBe('B');expect((await black.act(point(2,2))).code).toBe('GAME_NOT_PLAYING');
},60000);

it('reconnect survives server restart and disconnect never manufactures a win',async()=>{
  const {app,url,file,repo}=await setup(),{black,white,blackSeat,whiteSeat}=await pair(url);
  await black.act(point(0,0));await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);white.socket.close();await black.wait(message=>message.type==='state'&&message.room.players.W?.connected===false);
  expect((await black.act(point(0,1))).code).toBe('PEER_OFFLINE');expect(replayOnlineGame(black.room.record).result).toBeNull();
  await app.close();const restarted=await createOnlineServer({distDir:join(file,'..'),repository:repo}),port=await restarted.listen(0);disposals.push(()=>restarted.close());
  const b=await peer(`http://127.0.0.1:${port}`),w=await peer(`http://127.0.0.1:${port}`);await b.request({type:'resume',code:blackSeat.code,token:blackSeat.token});const recovered=await w.request({type:'resume',code:whiteSeat.code,token:whiteSeat.token});
  expect(recovered.membership.color).toBe('W');expect(replayOnlineGame(recovered.room.record).board[0][0]).toBe('B');expect(replayOnlineGame(recovered.room.record).toPlay).toBe('W');
  await b.wait(message=>message.type==='state'&&message.room.players.W?.connected===true);await w.act(point(4,4));expect(replayOnlineGame(w.room.record).board[4][4]).toBe('W');
},60000);

it('failed writes leave the authoritative game unchanged and a damaged store is not deleted',async()=>{
  let saved:unknown[]=[],fail=false;const repo:RoomRepository={load:async()=>saved,save:async value=>{if(fail)throw Error('injected write failure');saved=structuredClone(value);}};
  const {url}=await setup(repo),{black,white}=await pair(url),revision=black.room.revision;fail=true;expect((await black.act(point(0,0))).code).toBe('SAVE_FAILED');expect(black.room.revision).toBe(revision);expect(replayOnlineGame(black.room.record).moves).toHaveLength(0);fail=false;
  await black.act(point(0,0));await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);
  const dir=await mkdtemp(join(tmpdir(),'go-bad-store-'));disposals.push(()=>rm(dir,{recursive:true,force:true}));const filename=join(dir,'rooms.json');await writeFile(filename,'{"schemaVersion":999}');await expect(fileRoomRepository(filename).load()).rejects.toThrow();expect(await readFile(filename,'utf8')).toBe('{"schemaVersion":999}');
},60000);

it('rejects cross-origin upgrades and keeps private files outside the static root',async()=>{
  const {url}=await setup();const status=await new Promise<number>((accept,reject)=>{const socket=new WebSocket(url.replace('http:','ws:')+'/api/online/ws',{origin:'https://other.example'});socket.on('error',()=>{});socket.on('unexpected-response',(_,response)=>{accept(response.statusCode!);response.resume();socket.terminate();});socket.on('open',()=>{socket.terminate();reject(Error('cross-origin upgrade was accepted'));});});expect(status).toBe(403);
  const response=await fetch(url+'/.env');expect(response.status).toBe(404);
},60000);

it('negotiated room chat is seat-bound, isolated, escaped data, idempotent and independent of game history',async()=>{
  const {url,file}=await setup(),{black,white,blackSeat,code}=await pair(url),other=await pair(url);
  const unnegotiated:ServerMessage[]=[];white.socket.on('message',data=>unnegotiated.push(JSON.parse(data.toString())));
  const before=black.room.revision;
  const enabled=await black.request({type:'enable-chat'});expect(enabled.chat.messages).toEqual([]);
  const id=black.send({type:'chat-send',text:'<img src=x onerror=alert(1)>\n一起下棋'});
  const first=await black.wait(message=>message.type==='chat-state'&&message.requestId===id);
  expect(first.chat.messages).toHaveLength(1);expect(first.chat.messages[0]).toMatchObject({color:'B',nickname:'TEST 黑',text:'<img src=x onerror=alert(1)>\n一起下棋'});
  black.socket.send(JSON.stringify({protocolVersion:1,type:'chat-send',requestId:id,text:'different duplicate'}));
  expect((await black.wait(message=>message.type==='chat-state'&&message.requestId===id)).chat.messages).toHaveLength(1);
  await black.act(point(0,0));await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);
  expect(unnegotiated.some(message=>message.type==='chat-state')).toBe(false);
  expect(black.room.revision).toBe(before+1);expect(black.room.record.events).toHaveLength(1);
  const whiteChat=await white.request({type:'enable-chat'});expect(whiteChat.chat.messages).toHaveLength(1);
  const reply=await white.request({type:'chat-send',text:'收到，轮到我'});expect(reply.chat.messages[1].color).toBe('W');
  await black.wait(message=>message.type==='chat-state'&&message.chat.messages.length===2);
  expect((await other.black.request({type:'enable-chat'})).chat.messages).toEqual([]);
  const outsider=await peer(url);expect((await outsider.request({type:'chat-send',text:'不能窥看'})).code).toBe('NOT_IN_ROOM');
  const saved=await readFile(file,'utf8');expect(saved).not.toContain('onerror');expect(saved).not.toContain('一起下棋');expect(saved).not.toContain('OnlineRoomChat');
  const resumed=await peer(url);await resumed.request({type:'resume',code,token:blackSeat.token});expect((await resumed.request({type:'enable-chat'})).chat.messages).toHaveLength(2);
},60000);

it('chat rejects spoofed authors, blank/long/control text and rate bursts without changing play',async()=>{
  const {url}=await setup(),{black,white}=await pair(url);await black.request({type:'enable-chat'});const revision=black.room.revision;
  for(const text of ['','  ','a'.repeat(501),'bad\u0000text']){
    black.send({type:'chat-send',text});const error=await black.wait(message=>message.type==='chat-error');expect(error.code).toBe('CHAT_BAD_TEXT');
  }
  black.send({type:'chat-send',text:'spoof',color:'W'});expect((await black.wait(message=>message.type==='chat-error')).code).toBe('BAD_MESSAGE');
  for(let i=0;i<3;i++)expect((await black.request({type:'chat-send',text:`消息 ${i}`})).type).toBe('chat-state');
  expect((await black.request({type:'chat-send',text:'过快'})).code).toBe('CHAT_RATE_LIMIT');expect(black.room.revision).toBe(revision);
  await black.act(point(0,0));await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);await white.act(point(4,4));expect(white.room.record.events).toHaveLength(2);
},60000);


it('chat retains at most 50 recent messages and clears across server restart without losing saved game',async()=>{
  const {app,url,file,repo}=await setup(),{black,white,blackSeat}=await pair(url);await black.act(point(0,0));await white.wait(message=>message.type==='state'&&message.room.record.events.length===1);await black.request({type:'enable-chat'});
  const base=Date.now(),clock=vi.spyOn(Date,'now');let last:any;
  try{for(let i=1;i<=55;i++){clock.mockReturnValue(base+i*3001);last=await black.request({type:'chat-send',text:`TEST ${i}`});}}finally{clock.mockRestore();}
  expect(last.chat.messages).toHaveLength(50);expect(last.chat.messages[0].sequence).toBe(6);expect(last.chat.messages[49].sequence).toBe(55);expect(last.chat.revision).toBe(56);
  await app.close();const restarted=await createOnlineServer({distDir:join(file,'..'),repository:repo}),port=await restarted.listen(0);disposals.push(()=>restarted.close());
  const restored=await peer(`http://127.0.0.1:${port}`);await restored.request({type:'resume',code:blackSeat.code,token:blackSeat.token});expect((await restored.request({type:'enable-chat'})).chat.messages).toEqual([]);expect(replayOnlineGame(restored.room.record).board[0][0]).toBe('B');
},60000);


it('a malformed game packet after chat negotiation returns a game error with its request ID',async()=>{
 const {url}=await setup(),{black}=await pair(url);await black.request({type:'enable-chat'});const before=black.room.revision;
 const denied=await black.request({type:'act',version:before,action:{type:'place',at:{row:0,col:0},color:'W'}});expect(denied.type).toBe('error');expect(denied.code).toBe('BAD_MESSAGE');expect(black.room.revision).toBe(before);expect(black.room.record.events).toHaveLength(0);
},60000);
