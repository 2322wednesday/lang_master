// Fallback screen for addresses that match no route (old links, typos): a calm "not found" with a
// way back home instead of the internal route name.
import { EmptyState, TopBar } from '../components/ui';
import type { Route } from '../lib/router';

export default function Placeholder({ route }: { route: Route }) {
  return (
    <>
      <TopBar title="화면을 찾을 수 없어요" back="/" />
      <EmptyState icon="map" title="없는 화면이에요">
        주소가 바뀌었거나 잘못 들어온 것 같아요.
        <span className="faint" style={{ display: 'block', marginTop: 4, overflowWrap: 'anywhere' }}>
          {route.path}
        </span>
      </EmptyState>
      <a className="btn block" href="#/">
        오늘 화면으로 가기
      </a>
    </>
  );
}
