const CODES = { bold: [1, 22], dim: [2, 22], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39], magenta: [35, 39], cyan: [36, 39] };
export const styleText = (f, s, on) => (on && s ? `\u001b[${CODES[f][0]}m${s}\u001b[${CODES[f][1]}m` : s);
export const wantsColor = (stream, env = process.env) => (env.NO_COLOR ? false : env.FORCE_COLOR ? env.FORCE_COLOR !== '0' : Boolean(stream.isTTY));
