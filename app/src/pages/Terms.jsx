import { useState } from 'react';
import { marked } from 'marked';
import tos from '../../../docs/terms/01-이용약관.md?raw';
import privacy from '../../../docs/terms/02-개인정보-처리방침.md?raw';
import consent from '../../../docs/terms/03-집계데이터-이용-동의.md?raw';

// 약관 초안 (docs/terms의 마크다운을 그대로 표시). 모든 문서는 변호사 검토 전 초안
const DOCS = [
  { id: 'tos', label: '이용약관', md: tos },
  { id: 'privacy', label: '개인정보 처리방침', md: privacy },
  { id: 'consent', label: '집계 데이터 이용 동의', md: consent },
];

export default function Terms() {
  const initial = DOCS.find((d) => window.location.hash.endsWith(d.id))?.id || 'tos';
  const [tab, setTab] = useState(initial);
  const doc = DOCS.find((d) => d.id === tab);
  return (
    <div className="page">
      <p className="draft-note">⚖️ 아래 문서는 모두 <strong>초안</strong>이며 변호사 검토 전입니다. [대괄호] 부분은 운영 주체·도메인이 정해지면 채웁니다.</p>
      <div className="seg doc-tabs">
        {DOCS.map((d) => <button key={d.id} type="button" className={tab === d.id ? 'on' : ''} onClick={() => setTab(d.id)}>{d.label}</button>)}
      </div>
      {/* 저장소의 고정 문서만 표시하므로 사용자 입력이 섞이지 않음 */}
      <article className="card terms" dangerouslySetInnerHTML={{ __html: marked.parse(doc.md) }} />
    </div>
  );
}
