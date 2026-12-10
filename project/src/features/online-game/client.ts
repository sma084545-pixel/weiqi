import type {GameState} from '../../core/content.generated';
import {replayOnlineGame,validatePublicRoom,validateRoomChat,validateContinuationState,type RoomChatSnapshot,type ClientMessage,type OnlineAction,type OnlineMembership,type PublicRoom,type ServerMessage,type ContinuationState} from './protocol';
import type {ContinuationPoint} from './continuation';

const SEAT_KEY='go-club:online-seat:v1';
const roomSeatKey=(code:string)=>`${SEAT_KEY}:${code}`;
export interface ConnectionState {status:'connecting'|'ready'|'reconnecting'|'offline'|'error';room:PublicRoom|null;game:GameState|null;membership:OnlineMembership|null;shareUrl:string|null;pending:boolean;message:string;chatSupported:boolean;chat:RoomChatSnapshot|null;chatPending:boolean;chatMessage:string;chatAck:string|null;continuationSupported:boolean;continuation:ContinuationState|null;continuationMessage:string}
export const initialConnection:ConnectionState={status:'connecting',room:null,game:null,membership:null,shareUrl:null,pending:false,message:'正在连接联机服务…',chatSupported:false,chat:null,chatPending:false,chatMessage:'',chatAck:null,continuationSupported:false,continuation:null,continuationMessage:''};
type Outgoing<T> = T extends {protocolVersion:1;requestId:string} ? Omit<T,'protocolVersion'|'requestId'> : never;
type Intent=Outgoing<ClientMessage>;
const savedSeat=(key=SEAT_KEY):OnlineMembership|null=>{try{const saved=JSON.parse(sessionStorage.getItem(key)??'null');return saved?.schemaVersion===1&&saved.rulesetId==='GO-CLUB-AREA-1'&&typeof saved.code==='string'&&typeof saved.token==='string'&&['B','W'].includes(saved.color)?{code:saved.code,token:saved.token,color:saved.color}:null;}catch{return null;}};
const remember=(seat:OnlineMembership)=>{try{const data=JSON.stringify({schemaVersion:1,id:'LOCAL-ONLINE-SEAT',revision:1,rulesetId:'GO-CLUB-AREA-1',...seat});sessionStorage.setItem(SEAT_KEY,data);sessionStorage.setItem(roomSeatKey(seat.code),data);}catch{/* The UI remains usable; a refresh may require a new room. */}};
const requestId=()=>{const bytes=new Uint8Array(12);crypto.getRandomValues(bytes);return [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');};
const endpoint=()=>{const url=new URL('./api/online/ws',document.baseURI);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.hash='';return url.href;};

export class OnlineClient {
  state:ConnectionState={...initialConnection,membership:savedSeat()};
  private socket:WebSocket|null=null;
  private stopped=false;
  private timer:ReturnType<typeof setTimeout>|null=null;
  private pendingTimer:ReturnType<typeof setTimeout>|null=null;
  private pendingId:string|null=null;
  private pendingContinuation=false;
  private seats=new Map<string,OnlineMembership>();
  private chatTimer:ReturnType<typeof setTimeout>|null=null;
  private chatPendingId:string|null=null;
  private clearChatPending(message=''){
    if(this.chatTimer)clearTimeout(this.chatTimer);this.chatTimer=null;this.chatPendingId=null;
    this.emit({chatPending:false,...(message?{chatMessage:message}:{})});
  }
  private enableChat(){
    if(this.state.chatSupported&&this.socket?.readyState===WebSocket.OPEN)this.socket.send(JSON.stringify({protocolVersion:1,type:'enable-chat',requestId:requestId()} satisfies ClientMessage));
  }
  private enableContinuation(){
    if(this.state.continuationSupported&&this.socket?.readyState===WebSocket.OPEN)this.socket.send(JSON.stringify({protocolVersion:1,type:'enable-continuation',requestId:requestId()} satisfies ClientMessage));
  }
  private attempts=0;
  private resumeOnHello=true;
  constructor(private notify:(state:ConnectionState)=>void,private url=endpoint()){}
  private emit(patch:Partial<ConnectionState>){this.state={...this.state,...patch};this.notify(this.state);}
  private clearPending(){if(this.pendingTimer)clearTimeout(this.pendingTimer);this.pendingTimer=null;this.pendingId=null;this.pendingContinuation=false;this.emit({pending:false});}
  private room(value:unknown){const room=validatePublicRoom(value);if(this.state.room?.code===room.code&&room.revision<this.state.room.revision)throw Error('服务器棋局版本比本页旧，已保留本页记录；请先导出备份并联系主持者。');const game=replayOnlineGame(room.record,this.state.game??undefined);return {room,game,status:'ready',message:room.message} as const;}
  private online=()=>{if(!this.stopped)this.connect();};
  private offline=()=>{this.clearChatPending('网络已断开。未确认的消息保留在输入框；联网后先查看聊天记录再重试。');this.socket?.close();this.emit({status:'offline',pending:false,message:'网络已断开，棋局保留；联网后会尝试恢复，不会判负。'});};
  start(){window.addEventListener('online',this.online);window.addEventListener('offline',this.offline);this.connect();}
  stop(){this.stopped=true;this.clearChatPending();if(this.timer)clearTimeout(this.timer);if(this.pendingTimer)clearTimeout(this.pendingTimer);window.removeEventListener('online',this.online);window.removeEventListener('offline',this.offline);this.socket?.close(1000,'PAGE_LEFT');}
  retry(){this.stopped=false;this.connect();}
  private connect(){
    if(this.stopped)return;if(this.timer)clearTimeout(this.timer);this.timer=null;
    const old=this.socket;this.socket=null;old?.close();this.clearPending();this.clearChatPending();this.emit({chatSupported:false,chat:null,continuationSupported:false,continuation:null,continuationMessage:''});
    if(!navigator.onLine){this.emit({status:'offline',message:'当前离线；本机教学与同屏棋盘仍可用，联机需恢复网络。'});return;}
    this.emit({status:this.state.room?'reconnecting':'connecting',message:this.state.room?'正在恢复房间连接…':'正在连接联机服务…'});
    let socket:WebSocket;try{socket=new WebSocket(this.url);}catch{this.emit({status:'error',message:'浏览器未能建立联机连接，请检查网络或联系房主。'});return;}this.socket=socket;
    socket.onerror=()=>{/* close supplies the retry path without exposing low-level exceptions. */};
    socket.onmessage=event=>{
      if(this.stopped||this.socket!==socket)return;
      try{
        const value=JSON.parse(String(event.data)) as ServerMessage;
        if(value.protocolVersion!==1)throw Error('联机版本不兼容，请保存当前棋局后更新页面。');
        if(value.type==='hello'){
          if(value.rulesetId!=='GO-CLUB-AREA-1')throw Error('联机规则不兼容，不能加入。');
          this.attempts=0;this.emit({chatSupported:value.capabilities?.roomChat===1,continuationSupported:value.capabilities?.reviewContinuation===1,status:'ready',shareUrl:value.shareUrl&&/^https?:\/\//.test(value.shareUrl)?value.shareUrl:null,message:'已连接，可以创建或加入房间。'});
          if(this.resumeOnHello&&this.state.membership){const {code,token}=this.state.membership;this.send({type:'resume',code,token});}
        }else if(value.type==='joined'){
          const member=value.membership;if(!member||typeof member.token!=='string'||!['B','W'].includes(member.color)||member.code!==value.room?.code)throw Error('座位同步数据不正确。');
          const synced=this.room(value.room);
          if(this.state.room?.code!==member.code)this.clearChatPending();
          const previous=this.state.membership;
          if(previous){this.seats.set(previous.code,previous);remember(previous);}
          this.seats.set(member.code,member);
          remember(member);
          this.emit({...synced,membership:member,chat:null,continuation:null,continuationMessage:''});
          this.clearPending();this.enableChat();this.enableContinuation();
        }else if(value.type==='state'){
          this.emit(this.room(value.room));if(value.requestId===this.pendingId)this.clearPending();
        }else if(value.type==='continuation-state'){
          if(value.code!==this.state.room?.code)return;
          const continuation=validateContinuationState(value.continuation,value.code);
          this.emit({continuation,continuationMessage:value.notice??this.state.continuationMessage});
          if(value.requestId===this.pendingId)this.clearPending();
        }else if(value.type==='chat-state'){
          try{
            const chat=validateRoomChat(value.chat);
            if(chat.code!==this.state.room?.code)throw Error('聊天消息不属于当前房间。');
            this.emit({chat,chatMessage:''});
            if(value.requestId===this.chatPendingId){this.clearChatPending();this.emit({chatAck:value.requestId});}
          }catch(error){this.clearChatPending();this.emit({chatMessage:(error as Error).message});}
        }else if(value.type==='chat-error'){
          if(!value.requestId||value.requestId===this.chatPendingId)this.clearChatPending();
          this.emit({chatMessage:value.message});
        }else if(value.type==='error'){
          const issue=this.pendingContinuation&&value.requestId===this.pendingId;
          if(value.room)this.emit(this.room(value.room));if(!value.requestId||value.requestId===this.pendingId)this.clearPending();
          const lostSeat=['ROOM_NOT_FOUND','ROOM_AUTH_FAILED','NOT_IN_ROOM'].includes(value.code)&&Boolean(this.state.room);
          this.emit({status:lostSeat?'error':'ready',message:lostSeat?`${value.message} 本页保留最后的棋局供导出，也可返回大厅重新建房。`:value.message,...(issue?{continuationMessage:value.message}:{})});
        }else if(value.type==='left'){
          this.resumeOnHello=false;this.clearPending();this.clearChatPending();this.emit({chat:null,chatAck:null,room:null,game:null,continuation:null,continuationMessage:'',status:'ready',message:'已返回大厅，原座位保留；可恢复上次房间，或创建新房间。'});
        }else throw Error('联机服务返回了未知消息，已暂停操作。');
      }catch(error){this.stopped=true;this.clearPending();socket.close(1002,'INVALID_STATE');this.emit({status:'error',message:(error as Error).message||'同步数据未通过校验，已暂停操作。'});}
    };
    socket.onclose=event=>{
      if(this.stopped||this.socket!==socket)return;this.clearPending();this.clearChatPending('连接已中断。若有消息未确认，请在重连后核对记录再发送。');
      if(event.code===4009||event.code===1008){this.stopped=true;this.emit({status:'error',message:event.code===4009?'这个座位已在另一页面恢复；本页暂停操作。':'连接已暂停，请稍后再重连。'});return;}
      if(!navigator.onLine){this.emit({status:'offline',message:'网络已断开，棋局已保留；联网后恢复。'});return;}
      if(!this.state.membership){this.emit({status:'error',message:'暂时连不上联机服务。请确认网址与网络，或联系房主启动服务；也可以返回同屏对弈。'});return;}
      this.emit({status:'reconnecting',message:'连接中断，正在重连；棋局不判负。'});this.timer=setTimeout(()=>this.connect(),Math.min(15000,1000*2**this.attempts++));
    };
  }
  private send(intent:Intent){
    if(this.state.pending||this.state.status!=='ready'||this.socket?.readyState!==WebSocket.OPEN)return false;
    const id=requestId();this.pendingId=id;this.pendingContinuation=intent.type.startsWith('continuation-');
    this.emit({pending:true,...(this.pendingContinuation?{continuationMessage:''}:{})});
    this.socket.send(JSON.stringify({protocolVersion:1,requestId:id,...intent} satisfies ClientMessage));
    this.pendingTimer=setTimeout(()=>{this.pendingTimer=null;this.emit({message:'尚未收到操作确认，正在重新同步，请勿重复落子。'});this.connect();},20000);
    return true;
  }
  sendChat(text:string):string|null {
    if(this.state.chatPending||!this.state.chatSupported||!this.state.chat||!this.state.room||this.state.status!=='ready'||this.socket?.readyState!==WebSocket.OPEN)return null;
    if(!text.trim()||text.length>500){this.emit({chatMessage:'请输入1至500字的文字。'});return null;}
    const id=requestId();this.chatPendingId=id;this.emit({chatPending:true,chatMessage:'',chatAck:null});
    this.socket.send(JSON.stringify({protocolVersion:1,type:'chat-send',requestId:id,text} satisfies ClientMessage));
    this.chatTimer=setTimeout(()=>{this.clearChatPending('消息尚未确认，输入内容已保留。请先重新连接并核对记录，避免重复发送。');},15000);
    return id;
  }
  create(nickname:string,size:number,komi:number){this.resumeOnHello=true;return this.send({type:'create',nickname,size,komi});}
  join(nickname:string,code:string){this.resumeOnHello=true;return this.send({type:'join',nickname,code});}
  resume(){const seat=this.state.membership??savedSeat();if(seat)return this.send({type:'resume',code:seat.code,token:seat.token});return false;}
  act(action:OnlineAction){if(!this.state.room)return false;return this.send({type:'act',version:this.state.room.revision,action});}
  offerContinuation(point:ContinuationPoint,version:number){return this.send({type:'continuation-offer',version,point});}
  answerContinuation(id:string,accept:boolean){return this.send({type:'continuation-answer',id,accept});}
  enterContinuation(id:string){return this.send({type:'continuation-enter',id});}
  returnToSource(){
    const source=this.state.room?.continuation?.sourceCode;
    const seat=source&&(this.seats.get(source)??savedSeat(roomSeatKey(source)));
    if(seat)return this.send({type:'continuation-return',token:seat.token});
    this.emit({continuationMessage:'当前会话没有原房间的恢复凭据。请使用原来对局的浏览器。'});
    return false;
  }
  leave(){
    if(this.state.status==='ready')return this.send({type:'leave'});
    // Explicitly leaving a disconnected/lost room must have a local recovery path.
    this.resumeOnHello=false;this.stopped=false;this.clearPending();
    this.clearChatPending();this.emit({chat:null,chatAck:null,room:null,game:null,continuation:null,continuationMessage:'',message:'已返回大厅，原座位凭据暂时保留；联网后可重新选择。'});this.connect();return true;
  }
}
