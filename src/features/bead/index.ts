export { BeadLab } from './ui/BeadLab';
export { paintBead, BEAD_VIEW_DEFAULT } from './ui/paintBead';
export { ForceChart } from './ui/ForceChart';
export { BeadSimulation, DEFAULT_PARAMS } from './model/sim';
export { runOne, runRepeatSeries, runGrid, verdictFor, selfCheck } from './model/batch';
export { SUPPORTS, SUPPORT_LIST, NOTCHED_SUPPORT_IDS } from './model/supports';
export type {
  RunRecord, RunEvent, Sample, BeadParams, SupportSpec, SupportId,
  OutcomeCode, Verdict, SweepCell, SelfCheck,
} from './model/types';
