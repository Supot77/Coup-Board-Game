import { useId, useState } from 'react';
import ActionCharacter from './ActionCharacter';
import PlayingCard from './PlayingCard';
import RoleBadge from './RoleBadge';
import { getActionLabel, getPassConsequence } from '../core/gameHelp';

export default function ResponseDecision({ gameState, pending, players, myPlayer, userToken, timeLeft, responseTimeoutSeconds = 15, waitingForMe,
  isProcessing, ownedRoles, blockRoles, challengeAllowed, claimedRole, animateCharacter, inline = false,
  handleVotePass, handleChallenge, handleBlock }: any) {
  const [peek, setPeek] = useState(false);
  const consequenceId = useId();
  const blocking = gameState === 'waiting_for_block_responses';
  const source = players.find((player: any) => player.id === pending?.sourceId);
  const target = players.find((player: any) => player.id === pending?.targetId);
  const blocker = players.find((player: any) => player.id === pending?.blockerId);
  const held = blockRoles.filter((role: string) => ownedRoles.has(role));
  const bluff = blockRoles.filter((role: string) => !ownedRoles.has(role));
  const passConsequence = getPassConsequence(pending?.actionName, blocking, pending?.targetId === userToken);
  const targetedAssassination = !blocking && pending?.actionName === 'Assassinate' && pending?.targetId === userToken;
  const passCaption = blocking ? 'ยอมรับการบล็อก' : pending?.targetId === userToken && pending?.actionName === 'Assassinate' ? 'เสียอิทธิพล 1 ใบ'
    : pending?.targetId === userToken && pending?.actionName === 'Steal' ? 'เสียสูงสุด 2 เหรียญ'
    : pending?.actionName === 'Tax' ? 'อีกฝ่ายรับ 3 เหรียญ' : pending?.actionName === 'ForeignAid' ? 'อีกฝ่ายรับ 2 เหรียญ'
    : pending?.actionName === 'Exchange' ? 'อีกฝ่ายสลับไพ่' : 'ให้แอคชั่นดำเนินต่อ';
  const canAct = waitingForMe && !isProcessing && timeLeft !== 0;
  const totalSeconds = Math.max(1, Number(responseTimeoutSeconds) || 15);
  const clockRatio = timeLeft === null ? 1 : Math.min(1, Math.max(0, timeLeft / totalSeconds));
  const clockUrgent = timeLeft !== null && timeLeft <= 5;

  return <div className="response-decision" data-inline={inline}>
    <div className="response-decision-summary">
      <p className="event-description">{blocking ? <><b title={blocker?.name}>{blocker?.name}</b> อ้างว่ามี <strong>{claimedRole}</strong> บล็อก {getActionLabel(pending?.actionName)}</>
        : <><b title={source?.name}>{source?.name}</b> {claimedRole && claimedRole !== 'ทั่วไป' ? <>อ้างว่ามี <strong>{claimedRole}</strong> · </> : null}<strong>{getActionLabel(pending?.actionName)}</strong>{target && <> → <b title={target.name}>{target.id === userToken ? 'คุณ' : target.name}</b></>}</>}</p>
      {waitingForMe && <>
        <p className="decision-clock" role="timer" data-urgent={clockUrgent}>
          {timeLeft === null ? 'กำลังซิงค์เวลาตอบโต้…' : timeLeft === 0 ? 'หมดเวลาตอบโต้ · รอดำเนินเกมต่อ' : `เวลาตัดสินใจ ${timeLeft} วินาที`}
        </p>
        {timeLeft !== null && <div className="decision-clock-bar" data-urgent={clockUrgent} aria-hidden="true">
          <span style={{ transform: `scaleX(${clockRatio})` }} />
        </div>}
      </>}
    </div>
    <div className="response-decision-details">
      <ActionCharacter role={claimedRole} animate={animateCharacter} blocking={blocking} />
      <div className="response-decision-side">
        {waitingForMe && <aside className="response-guide" aria-label="คำแนะนำการตอบโต้">
          {blocking ? <p>ยอมรับการบล็อก หรือจับโกหก {claimedRole}</p> : <>
            {held.length > 0 && <p className="held-role-advice">มี {held.join(' / ')} · บล็อกได้จริง</p>}
            {blockRoles.length > 0 && held.length === 0 && <p>ไม่มีบทบาทสำหรับบล็อกครั้งนี้</p>}
            {bluff.length > 0 && <p>อ้าง {bluff.join(' / ')} บล็อกได้ (เสี่ยงเสีย 1 ใบ)</p>}
            {blockRoles.length === 0 && <p>{['Steal', 'Assassinate'].includes(pending?.actionName) ? 'คุณไม่ได้เป็นเป้าหมาย · บล็อกไม่ได้' : `${getActionLabel(pending?.actionName)} บล็อกไม่ได้`}</p>}
          </>}
          {targetedAssassination && <p>ถ้าจับโกหกผิดหรืออ้าง Contessa พลาด อาจเสียรวม 2 ใบ</p>}
          <details className="response-explanation"><summary>ผลของแต่ละตัวเลือก</summary>
            <p>{passConsequence}</p>
            {challengeAllowed && <p>จับโกหก: ตรวจ {claimedRole} คนแพ้เสียไพ่ 1 ใบ</p>}
          </details>
        </aside>}
        <button type="button" className="utility-button" aria-expanded={peek} onClick={() => setPeek(!peek)}>{peek ? 'ซ่อนไพ่ในมือ' : 'ดูไพ่ในมือของฉัน'}</button>
        {peek && <div className="influence-cards small-hand">{myPlayer.cards?.map((card: any, index: number) => <PlayingCard key={index} role={card.character} revealed={card.isDead} className="influence-card" />)}</div>}
        <p className="muted-copy">ปิดชั่วคราวได้ (ยังไม่ถือว่าผ่าน)</p>
      </div>
    </div>
    <div className="response-decision-controls">
      {waitingForMe ? <div className="response-buttons">
        <button className="action-choice response-btn-pass" aria-label="ปล่อยผ่าน" aria-describedby={consequenceId} disabled={!canAct} onClick={handleVotePass}><span>ปล่อยผ่าน</span><small>{passCaption}</small></button>
        {challengeAllowed && <button className="action-choice danger-choice response-btn-challenge" aria-label="จับโกหก" disabled={!canAct} onClick={handleChallenge}><span>จับโกหก</span><small>{targetedAssassination ? 'ท้าผิด อาจเสียไพ่ 2 ใบ' : 'ท้าผิด เสียไพ่ 1 ใบ'}</small></button>}
        {blockRoles.map((role: string) => {
          const owned = ownedRoles.has(role);
          return <button key={role} className={`action-choice ${owned ? 'response-btn-block-owned' : 'response-btn-block-bluff'}`}
            aria-label={`บล็อก · ${role}`} disabled={!canAct} onClick={() => handleBlock(role)}>
            <span><RoleBadge role={role} owned={owned} />บล็อก · {role}</span>
            <small>{owned ? 'คุณมีบทบาทนี้' : 'สวมบทบาท'}</small>
          </button>;
        })}
      </div> : <p className="response-waiting" role="status">{myPlayer.isDead ? 'คุณตกรอบแล้ว สามารถดูเกมต่อได้' : 'คุณไม่ต้องตอบเพิ่ม · รอผู้เล่นอื่นตัดสินใจ'}</p>}
      <span id={consequenceId} className="sr-only">{passConsequence}</span>
    </div>
  </div>;
}
