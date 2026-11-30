import crypto from "node:crypto";

/* Code de vérification email à 6 chiffres. Fonctions PURES, testées dans
   tests/verificationCode.test.js. */

// Au-delà de 5 codes erronés, le code en cours est invalidé : 6 chiffres
// devinés sans limite se trouvent en quelques milliers d'essais.
export const MAX_VERIFY_CODE_ATTEMPTS = 5;

export const TOO_MANY_VERIFY_ATTEMPTS_MESSAGE =
  "Trop de codes incorrects. Ce code n'est plus valable : demandez un nouveau code.";

// Générateur cryptographique (Math.random est prévisible), 100000 à 999999.
export function generateVerificationCode() {
  return String(crypto.randomInt(100000, 1000000));
}

// true quand le nombre d'essais erronés atteint la limite.
export function isVerifyAttemptLimitReached(attempts) {
  return Number(attempts) >= MAX_VERIFY_CODE_ATTEMPTS;
}
