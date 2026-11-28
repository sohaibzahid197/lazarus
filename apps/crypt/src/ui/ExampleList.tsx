'use client';

// Example message list (Requirements 2.2, judge fixes 3.4, 3.5). Activating an
// example sends its text at once through `onExample`; the Compose_Field is left
// as it was. Buttons are disabled while sending is disabled (request in
// flight or parts still dripping). Below 768px the list is a horizontal row
// shown above the Phone_Mock by CSS `order`; DOM and tab order are unchanged.
import { hasUrdu, textDirection } from './direction';
import { EXAMPLE_MESSAGES } from './examples';

export interface ExamplesProps {
  readonly onExample: (text: string) => void;
  readonly disabled: boolean;
}

export function Examples({ onExample, disabled }: ExamplesProps) {
  return (
    <section className="examples" aria-labelledby="examples-heading">
      <h2 id="examples-heading" className="examples__heading">
        Try an example
      </h2>
      <ul className="examples__list">
        {EXAMPLE_MESSAGES.map((text) => (
          <li key={text} className="examples__item">
            <button
              type="button"
              className="examples__button"
              lang={hasUrdu(text) ? 'ur' : undefined}
              dir={textDirection(text)}
              disabled={disabled}
              onClick={() => {
                onExample(text);
              }}
            >
              {text}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
