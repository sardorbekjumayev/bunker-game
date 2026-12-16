export default function Rules() {
  return (
    <div className="rules">
      <p>
        A catastrophe has struck. There is a bunker nearby — but it only has room for <b>half</b> of the group. Over five rounds
        you reveal who you are, argue, and vote out the people the bunker can do without. Your goal: get inside, and make sure the
        group inside can actually survive.
      </p>
      <h4>Your character</h4>
      <p>
        Everyone secretly gets six character cards — <b>Profession, Biology</b> (sex, age, orientation), <b>Health, Hobby, Baggage</b>{' '}
        and a <b>Fact</b> about you — plus one <b>Special card</b> that can bend the rules once. Only you see your hidden cards.
      </p>
      <h4>A round</h4>
      <ol>
        <li>A new card of the bunker is revealed (5 in total — one per round).</li>
        <li>
          Players take turns. On your turn reveal <b>one</b> of your cards and argue why you are useful (≈30 s). In round 1 everyone
          must reveal their <b>Profession</b>.
        </li>
        <li>Open discussion (≈1 min): question others, defend yourself.</li>
        <li>
          <b>Vote</b> — from round 2 on, according to the schedule shown in the header. The player with the most votes is exiled and
          all their cards are revealed. Exiled players stay in the game: they keep talking, the most recently exiled player still
          votes, and they can play exile-only special cards.
        </li>
      </ol>
      <h4>Ties</h4>
      <p>Tied players each get a final word, then everyone re-votes between them. If it is still a tie, fate decides by lot.</p>
      <h4>Special cards</h4>
      <p>
        Play your special card at the right moment — some only during a vote, some only once you are exiled. "Protect…" cards are
        passive: they trigger on their own and force you to vote against yourself next time.
      </p>
      <h4>Final</h4>
      <p>
        After round 5 the doors close. All cards of the survivors are revealed, together with the <b>threats</b> (usually 2) that
        will hit the bunker. Discuss whether the group inside can handle them. Then <b>everyone</b>, including the exiles, votes:
        do they survive? A majority (or a tie) means the bunker group survives.
      </p>
      <h4>The host</h4>
      <p>
        The person who opens the room is the host: their device runs the game, so keep that phone/tab open and the screen on. The
        host moves the game to the next step, can skip slow players and close a vote early.
      </p>
    </div>
  );
}
