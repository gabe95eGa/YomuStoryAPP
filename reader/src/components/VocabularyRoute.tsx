import type { ReviewProps } from './Review';
import type { ReadingHistory } from '../lib/history';
import { useMemo } from 'react';
import { VocabularyPage } from './VocabularyPage';
import { createLearnerContextService, type LearnerContextService } from '../lib/learnerContext';
import type { BackupService } from '../lib/backup';
import type { VocabularyStateService } from '../lib/vocabulary';

export default function VocabularyRoute({ reviews, onReviews, history, backup, contextService, vocabulary }: ReviewProps & { history: ReadingHistory; backup: BackupService; contextService?: LearnerContextService; vocabulary: VocabularyStateService }) {
  const generationContext = useMemo(() => contextService ?? createLearnerContextService(vocabulary), [contextService, vocabulary]);
  return <VocabularyPage reviews={reviews} onReviews={onReviews} history={history} backup={backup} generationContext={generationContext} usesExampleProfile={!contextService} />;
}
