// Fill these in at launch. Nothing else in the code needs to change.
export const CONFIG = {
  // Contract address (CA) of $VEIN on pump.fun. Leave empty until launch.
  ca: 'Bvg2TTbb7cavdk8SNKtL8fLyBWnnG9WNWLtDtLAtpump',
  // X (Twitter) profile of the coin.
  x: 'https://x.com/',
  // Public domain, for share links.
  domain: 'https://minevein.fun',
  // Fee wallet that pays the miners. Shown on the payouts section once set.
  feeWallet: '',
  // Lowest number of leading zero bits that counts as a proof.
  targetBits: 26,
  // The score server (Supabase). The key is a publishable one: it can only call vein_state and vein_submit.
  api: 'https://vbwoptxrrmamcbeurjlo.supabase.co',
  publicKey: 'sb_publishable_IIKP_HPcqoaa-1Zjq0Yl-w_SoVt7cY4'
};
