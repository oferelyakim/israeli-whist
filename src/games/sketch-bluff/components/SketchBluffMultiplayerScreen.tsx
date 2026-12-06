import type { MultiplayerScreenProps } from '../../registry';
import SketchBluffScreen from './SketchBluffScreen';

/**
 * Sketch Bluff runs its own rooms (`party/{code}`, a TV host plus phones), not
 * the seat-based card-game rooms, so this just shows the normal entry screen.
 */
export default function SketchBluffMultiplayerScreen({ onBack }: MultiplayerScreenProps) {
  return <SketchBluffScreen settings={null} onBack={onBack} />;
}
