// Estrella / diamante concavo tipo insignia IDC
export default function BadgeStar({ size = 180, color = '#CF1A20', label = 'IDC', category }) {
  const path = 'M 100,5 C 118,70 130,82 195,100 C 130,118 118,130 100,195 C 82,130 70,118 5,100 C 70,82 82,70 100,5 Z';
  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: 'block' }}
    >
      <defs>
        <linearGradient id={`g-${color.slice(1)}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.95" />
          <stop offset="100%" stopColor={color} stopOpacity="0.75" />
        </linearGradient>
      </defs>
      <path d={path} fill={`url(#g-${color.slice(1)})`} />
      {category && (
        <text
          x="100"
          y="86"
          textAnchor="middle"
          fontFamily="Poppins, sans-serif"
          fontSize="13"
          fontWeight="700"
          fill="#fff"
          letterSpacing="1.5"
        >
          {category}
        </text>
      )}
      <text
        x="100"
        y={category ? 120 : 112}
        textAnchor="middle"
        fontFamily="Poppins, sans-serif"
        fontSize="32"
        fontWeight="900"
        fill="#fff"
        letterSpacing="-1"
      >
        {label}
      </text>
    </svg>
  );
}
