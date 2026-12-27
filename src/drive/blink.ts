/** The rhythm of every indicator in the city, for the lamps and for the relay you hear. */
export const blinks = (t: number) => t % 0.8 < 0.45;
