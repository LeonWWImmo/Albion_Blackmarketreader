// Shown wherever we just sent an account mail: new senders often land in the spam folder.
export const HELP_DISCORD = "https://discord.gg/HF2Ctg73m5";

export function MailHint({ className }: { className?: string }) {
  return (
    <p className={className}>
      No email? Look in your spam folder too, and mark it as "not spam" so the next ones arrive. Still nothing after a few
      minutes?{" "}
      <a href={HELP_DISCORD} target="_blank" rel="noreferrer">
        Ask us on Discord
      </a>
      .
    </p>
  );
}
