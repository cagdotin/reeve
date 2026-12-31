const channelsOf = (hex: string) => {
  const at = (start: number) => Number.parseInt(hex.slice(start, start + 2), 16);

  return { red: at(1), green: at(3), blue: at(5) };
};

const linear = (channel: number) => {
  const value = channel / 255;

  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const { blue, green, red } = channelsOf(hex);

  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
};

export const contrast = (a: string, b: string) => {
  const [first, second] = [luminance(a), luminance(b)];

  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

export const wcagLevel = (ratio: number) => {
  if (ratio >= 7) {
    return "AAA";
  }

  if (ratio >= 4.5) {
    return "AA";
  }

  return ratio >= 3 ? "Large text" : "Shapes only";
};

export const rgbOf = (hex: string) => {
  const { blue, green, red } = channelsOf(hex);

  return `${red} ${green} ${blue}`;
};

const sextant = (red: number, green: number, blue: number) => {
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);

  if (delta === 0) {
    return 0;
  }

  if (max === red) {
    return ((green - blue) / delta + 6) % 6;
  }

  return max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
};

export const hslOf = (hex: string) => {
  const channels = channelsOf(hex);
  const [red, green, blue] = [channels.red / 255, channels.green / 255, channels.blue / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  const hue = Math.round(sextant(red, green, blue) * 60);

  return `${hue} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}%`;
};
