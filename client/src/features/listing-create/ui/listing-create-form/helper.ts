import { ListingCreateStep } from '../../model';

export interface ListingFormStep {
  step: ListingCreateStep;
  id: string;
  label: string;
}

export function getSteps(finalStep: string): ListingFormStep[] {
  return [
    { step: ListingCreateStep.Room, id: 'room', label: 'Комната' },
    { step: ListingCreateStep.PriceRules, id: 'price', label: 'Цена и правила' },
    { step: ListingCreateStep.Photos, id: 'photos', label: 'Фотографии' },
    { step: ListingCreateStep.Review, id: 'publish', label: finalStep },
  ];
}
