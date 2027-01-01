import {useEffect, useId, useRef, useState} from 'react';
import type {Color, Size} from '../../core/content.generated';
import {AI_DIFFICULTIES, type AiDifficulty} from '../../core/analysis/ai-contract';
import {DEFAULT_GUIDED_OPTIONS, type GuidedOptions} from '../guided-play/types';
import {modeLabels, type AssistantSettings, type ContinuationMode} from './variations';

interface Props {
  initialMode: ContinuationMode;
  humanColor: Color;
  difficulty: AiDifficulty;
  nextColor: Color;
  size: Size;
  fromSetup: boolean;
  saving: boolean;
  issue: string;
  onClose: () => void;
  online?: {enabled:boolean};
  onStart: (mode: ContinuationMode | 'online', assistant?: AssistantSettings, setupTurn?: Color) => void;
}

const descriptions: Record<ContinuationMode, string> = {
  pair: '同一设备上，黑白双方轮流下棋。',
  variation: '留在复盘棋盘，试下一条可以保存的变化。',
  ai: '选择执色和难度，与 KataGo 继续对弈。',
  guided: '边下边学，可使用分层提示与局部讲解。',
};

export function ContinuationDialog({initialMode, humanColor, difficulty, nextColor, size, fromSetup, saving, issue, online, onClose, onStart}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [mode, setMode] = useState<ContinuationMode|'online'>(initialMode);
  const [owner, setOwner] = useState(humanColor);
  const [profile, setProfile] = useState(difficulty);
  const [partner, setPartner] = useState<GuidedOptions['opponent']>('local');
  const [first, setFirst] = useState(nextColor);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  return <dialog ref={dialog} className="full-dialog review-choice" aria-labelledby={titleId} onCancel={onClose}>
    <h1 id={titleId}>从当前盘面继续</h1>
    <form onSubmit={event => {
      event.preventDefault();
      const assistant: AssistantSettings | undefined = mode === 'ai'
        ? {mode, humanColor: owner, difficulty: profile}
        : mode === 'guided'
          ? {mode, options: {...DEFAULT_GUIDED_OPTIONS, size, humanColor: owner, opponent: partner}, hintUses: []}
          : undefined;
      onStart(mode, assistant, fromSetup ? first : undefined);
    }}>
      <fieldset><legend>选择续弈方式</legend>
        {(Object.keys(descriptions) as ContinuationMode[]).map(value => <label className="radio-card" key={value}>
          <input type="radio" name={titleId + '-mode'} checked={mode === value} onChange={() => setMode(value)}/>
          <span><strong>{value === 'variation' ? '创建复盘分支' : modeLabels[value]}</strong><small>{descriptions[value]}</small></span>
        </label>)}
        {online&&<label className="radio-card">
          <input type="radio" name={titleId + '-mode'} checked={mode === 'online'} disabled={!online.enabled} onChange={()=>setMode('online')}/>
          <span><strong>邀请原对手联机续弈</strong><small>{online.enabled
            ?'发送当前盘面，对方确认后双方可加入新房间。'
            :'请选择可重放的规则盘面，等原对手上线或处理当前邀请。'}</small></span>
        </label>}
      </fieldset>
      {fromSetup && <label>新局先行颜色<select value={first} onChange={event => setFirst(event.target.value as Color)}><option value="B">黑棋</option><option value="W">白棋</option></select><small>摆棋验证通过后将从这个盘面开始新历史。</small></label>}
      {(mode === 'ai' || mode === 'guided') && <label>你的执色<select value={owner} onChange={event => setOwner(event.target.value as Color)}><option value="B">黑棋</option><option value="W">白棋</option></select></label>}
      {mode === 'ai' && <label>AI 难度<select value={profile} onChange={event => setProfile(event.target.value as AiDifficulty)}>
        {Object.entries(AI_DIFFICULTIES).map(([id, value]) => <option key={id} value={id}>{value.label}</option>)}
      </select></label>}
      {mode === 'guided' && <label>辅助训练对手<select value={partner} onChange={event => setPartner(event.target.value as GuidedOptions['opponent'])}>
        <option value="local">本地教学伙伴（可离线）</option><option value="katago">KataGo（需连接引擎）</option>
      </select></label>}
      {issue && <p className="review-error" role="alert">{issue}</p>}
      <div className="dialog-actions"><button type="submit" className="primary-action" disabled={saving||(mode==='online'&&!online?.enabled)}>{mode === 'online' ? '发送续弈邀请' : mode === 'variation' ? '创建变化' : `开始${modeLabels[mode]}`}</button><button type="button" disabled={saving} onClick={onClose}>取消</button></div>
    </form>
  </dialog>;
}
