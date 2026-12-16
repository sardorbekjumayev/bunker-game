export default function Rules() {
  return (
    <div className="rules">
      <p>
        A disaster has struck. The bunker nearby has room for only some of you. The room creator decides how many places there are.
        Over five rounds you show who you are, argue, and vote out the people the bunker can do without.
      </p>
      <h4>Your character</h4>
      <p>
        Everyone secretly gets six cards: Profession, Biology (sex and age), Health, Hobby, Baggage and a Fact, plus one Special
        card that bends the rules once. Only you see your hidden cards. Once you open a card, everyone sees it.
      </p>
      <h4>A round runs by itself</h4>
      <ol>
        <li>
          Card opening: everyone opens one card at the same time. In round 1 it must be your Profession. If the timer runs out, a
          random card opens for you.
        </li>
        <li>Introductions: one by one, each player has a short turn to explain why the bunker needs them.</li>
        <li>Discussion: everyone talks. When all players still in the race press Ready, the discussion ends early.</li>
        <li>
          Voting: from the round shown in the lobby on, everyone still in the race votes once against another player. A vote cannot be
          changed. The player with the most votes is eliminated and all their cards open.
        </li>
      </ol>
      <h4>Ties</h4>
      <p>
        If the first vote ends in a tie, each tied player gets a short defence and everyone re-votes between them. If the re-vote is
        a tie too, or if nobody voted, the exile is drawn by lot.
      </p>
      <h4>Eliminated players</h4>
      <p>They stay in the room, keep talking, can play exile-only special cards, and the most recently eliminated player votes once more.</p>
      <h4>The end</h4>
      <p>
        When only as many players are left as the bunker has places, or after round 5, the doors close. All remaining cards and the
        threats are revealed. Everyone, the eliminated players too, votes whether the group inside will survive.
      </p>
      <h4>The room creator</h4>
      <p>
        The creator sets the room up and starts the game. After that nobody controls the pace: every timer runs on the creator's
        device and moves the game forward for everyone, so keep that device open with the screen on.
      </p>
    </div>
  );
}
