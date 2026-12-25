import type { EvaluationRecord, MilestoneRecord } from '../data/mockMilestones';

export const calculateMilestoneProgress = (m: MilestoneRecord): number => {
  if (m.totalTasks === 0) return 0;
  return Math.round((m.completedTasks / m.totalTasks) * 100);
};

export const calculateOverallProgress = (
  milestones: MilestoneRecord[]
): {
  overallPercentage: number;
  completedCount: number;
  totalCount: number;
  currentMilestone?: MilestoneRecord;
} => {
  const totalCount = milestones.length;
  const completedCount = milestones.filter((m) => m.status === 'completed').length;
  const currentMilestone = milestones.find((m) => m.status === 'current');

  if (totalCount === 0) {
    return { overallPercentage: 0, completedCount: 0, totalCount: 0 };
  }

  const totalProgressSum = milestones.reduce((sum, m) => {
    if (m.status === 'completed') return sum + 100;
    if (m.status === 'current') return sum + calculateMilestoneProgress(m);
    return sum;
  }, 0);

  const overallPercentage = Math.round(totalProgressSum / totalCount);

  return {
    overallPercentage,
    completedCount,
    totalCount,
    currentMilestone,
  };
};

export const calculateOverallEvaluationScore = (evalRecord: EvaluationRecord): number => {
  if (
    evalRecord.technicalSkills === undefined ||
    evalRecord.problemSolving === undefined ||
    evalRecord.communication === undefined ||
    evalRecord.professionalism === undefined
  ) {
    return 0;
  }

  const sum =
    evalRecord.technicalSkills +
    evalRecord.problemSolving +
    evalRecord.communication +
    evalRecord.professionalism;

  return Math.round((sum / 4) * 10) / 10;
};
