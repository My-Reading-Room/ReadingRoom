/**
 * Hidden SVG filters behind the painted look, rendered once in the root layout.
 * Use them from CSS on an empty layer behind the words, never on text itself
 * (filtered text blurs): `.paint-bg::before { filter: url(#paint) }`, see paint.css.
 *   #cut   rough, torn edge only (tracks, underlines)
 *   #paint brush texture plus rough edge (buttons, bars, patches)
 *   #wall  softer, wider texture for green panels a few hundred px wide
 */
export function PaintFilters() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" className="paint-filters">
      <defs>
        <filter id="cut" x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="3"
            seed="4"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="5"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter
          id="paint"
          x="-6%"
          y="-6%"
          width="112%"
          height="112%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.009 0.11"
            numOctaves="4"
            seed="9"
            result="t"
          />
          <feColorMatrix
            in="t"
            type="matrix"
            result="lite"
            values="0 0 0 0 1  0 0 0 0 0.95  0 0 0 0 0.82  0.62 0 0 0 -0.28"
          />
          <feColorMatrix
            in="t"
            type="matrix"
            result="dark"
            values="0 0 0 0 0.1  0 0 0 0 0.05  0 0 0 0 0.02  0 0.5 0 0 -0.23"
          />
          <feMerge result="m">
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="lite" />
            <feMergeNode in="dark" />
          </feMerge>
          <feComposite in="m" in2="SourceAlpha" operator="in" result="p" />
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.03"
            numOctaves="3"
            seed="2"
            result="n"
          />
          <feDisplacementMap in="p" in2="n" scale="4.5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter
          id="wall"
          x="-2%"
          y="-4%"
          width="104%"
          height="108%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.004 0.03"
            numOctaves="2"
            seed="11"
            result="t"
          />
          <feColorMatrix
            in="t"
            type="matrix"
            result="lite"
            values="0 0 0 0 0.75  0 0 0 0 0.9  0 0 0 0 0.7  0.22 0 0 0 -0.08"
          />
          <feMerge result="m">
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="lite" />
          </feMerge>
          <feComposite in="m" in2="SourceAlpha" operator="in" result="p" />
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.02"
            numOctaves="2"
            seed="2"
            result="n"
          />
          <feDisplacementMap in="p" in2="n" scale="4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}
