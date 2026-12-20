import { roleHelp } from '../core/gameHelp';

export default function HandGuide({ roles, isDead }: { roles: Set<string>; isDead: boolean }) {
  return <details className="hand-guide">
    <summary>ความสามารถไพ่ในมือ</summary>
    {isDead ? <p>ไม่มีไพ่เหลือแล้ว · ดูเกมต่อได้</p>
      : <ul>{[...roles].map(role => <li key={role}><b>{role}</b><span>{roleHelp[role]?.action}</span><span>{roleHelp[role]?.defence}</span></li>)}</ul>}
  </details>;
}
