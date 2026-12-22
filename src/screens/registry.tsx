// Route → screen mapping. Screens are lazy-loaded so the first paint stays fast.
import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import type { Route, RouteName } from '../lib/router';

type Screen = LazyExoticComponent<ComponentType<{ route: Route }>>;
const placeholder = lazy(() => import('./Placeholder'));

const Today = lazy(() => import('./Today'));
const Path = lazy(() => import('./Path'));
const Unit = lazy(() => import('./Unit'));
const Kana = lazy(() => import('./Kana'));
const SessionScreen = lazy(() => import('./SessionScreen'));
const Practice = lazy(() => import('./Practice'));
const Notes = lazy(() => import('./Notes'));
const Weak = lazy(() => import('./Weak'));
const Words = lazy(() => import('./Words'));
const ItemDetail = lazy(() => import('./ItemDetail'));
const Deck = lazy(() => import('./Deck'));
const DeckSet = lazy(() => import('./DeckSet'));
const DeckTriage = lazy(() => import('./DeckTriage'));
const AiHub = lazy(() => import('./AiHub'));
const Roleplay = lazy(() => import('./Roleplay'));
const PracticeSet = lazy(() => import('./PracticeSet'));
const ClaudeTest = lazy(() => import('./ClaudeTest'));
const Me = lazy(() => import('./Me'));
const Achievements = lazy(() => import('./Achievements'));
const Report = lazy(() => import('./Report'));
const Settings = lazy(() => import('./Settings'));
const Diagnostics = lazy(() => import('./Diagnostics'));
const Onboarding = lazy(() => import('./Onboarding'));

const SCREENS: Partial<Record<RouteName, Screen>> = {
  today: Today,
  path: Path,
  unit: Unit,
  kana: Kana,
  lesson: SessionScreen,
  unitReview: SessionScreen,
  kanaLesson: SessionScreen,
  checkpoint: SessionScreen,
  review: SessionScreen,
  deckLearn: SessionScreen,
  practiceRun: SessionScreen,
  practice: Practice,
  mistakeList: Notes,
  leeches: Weak,
  words: Words,
  item: ItemDetail,
  deck: Deck,
  deckSet: DeckSet,
  deckTriage: DeckTriage,
  ai: AiHub,
  roleplay: Roleplay,
  practiceSet: PracticeSet,
  claudeTest: ClaudeTest,
  me: Me,
  achievements: Achievements,
  report: Report,
  settings: Settings,
  diagnostics: Diagnostics,
  onboarding: Onboarding,
};

/** Routes rendered without the tab bar (focused flows). */
export const FULLSCREEN = new Set<RouteName>(['lesson', 'unitReview', 'kanaLesson', 'checkpoint', 'review', 'deckLearn', 'deckTriage', 'practiceRun', 'onboarding', 'claudeTest']);

export function RouteView({ route }: { route: Route }) {
  const C = SCREENS[route.name] ?? placeholder;
  return (
    <Suspense fallback={<div className="empty">불러오는 중…</div>}>
      <C route={route} />
    </Suspense>
  );
}
