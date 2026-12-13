/** The switch for the sounds of moves and answers on this device (ADR-101). */
import { useState } from 'react';
import { setSoundOn, soundOn } from '../app/sound';

export function SoundSwitch() {
  const [on, setOn] = useState(soundOn());
  return (
    <label className="sound-switch" data-testid="sound-switch">
      <input type="checkbox" role="switch" checked={on} onChange={(e) => { setOn(e.target.checked); setSoundOn(e.target.checked); }} />
      Sounds
    </label>
  );
}
