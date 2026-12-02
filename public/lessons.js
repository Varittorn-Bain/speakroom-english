// Each role-play has three observable communication goals. Matching happens locally.
const checkpoint = (label, ask, hint, example, match) => ({
  label,
  ask,
  hint,
  example,
  match,
});

const confirmWords =
  /\b(yes|yep|yeah|ok(?:ay)?|sure|great|perfect|agreed|deal|sounds good|see you|that works|let'?s|got it|thank you|thanks|understood|i will|i'll)\b/i;
const negative =
  /\b(no|not|never|can(?:not|'t)|won't|isn't|doesn't|busy|unavailable|unable|sorry|instead|too early|too late)\b/i;
const requestRepeat =
  /\b(say (?:that|it) again|repeat(?: that| it)?|pardon|speak (?:more )?slowly|more slowly|what did you say|didn'?t (?:hear|catch|understand)|couldn'?t (?:hear|catch|understand)|one more time|what do you mean)\b/i;
const question =
  /\?|\b(what|when|where|who|which|how|why|could you|can you|do you|did you|are you|would you|is it|you mean|do i|should i|shall we)\b/i;
const nextAction =
  /\b(i'll|i will|we'll|we will|let'?s|i can|we can|going to|will you|could you|can you|please|plan to)\b/i;
const humanTime =
  /\b(today|tomorrow|tonight|this (?:afternoon|morning|evening)|monday|tuesday|wednesday|thursday|friday|saturday|sunday|after lunch|before lunch|after work|next week|by noon)\b/i;

const numberWords =
  "one two three four five six seven eight nine ten eleven twelve".split(" ");
const wordHour = numberWords.join("|");
const hourWithMinute = new RegExp(
  "\\b(" + wordHour + ")(?:[ -]+(fifteen|thirty|forty[ -]five|fifty))?\\b",
  "i",
);
const alternateHour = new RegExp(
  "\\b(half past|quarter past|quarter to) (" + wordHour + "|[1-9]|1[0-2])\\b",
  "i",
);
const hourValue = (value) =>
  /^\d+$/.test(value) ? Number(value) : numberWords.indexOf(value) + 1;
function clockTime(text) {
  let h,
    m = 0;
  const alternate = text.match(alternateHour);
  const digital = text.match(
    /\b([01]?\d|2[0-3])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)?(?![\d:])/i,
  );
  const words = text.match(hourWithMinute);
  if (alternate) {
    h = hourValue(alternate[2]);
    m = { "half past": 30, "quarter past": 15, "quarter to": 45 }[alternate[1]];
    if (alternate[1] === "quarter to") h = (h + 11) % 12 || 12;
  } else if (digital) {
    h = Number(digital[1]);
    m = Number(digital[2] || 0);
  } else if (words) {
    h = hourValue(words[1]);
    m = words[2]
      ? { fifteen: 15, thirty: 30, fortyfive: 45, fifty: 50 }[
          words[2].replace(/[ -]/g, "")
        ]
      : 0;
  } else if (/\b(noon|midday)\b/.test(text)) {
    h = 12;
  } else {
    return "";
  }
  const meridiem =
    /\bp\.?m\.?\b|\b(in the afternoon|in the evening|tonight)\b/i.test(text) ||
    h > 12
      ? "pm"
      : /\ba\.?m\.?\b|\bin the morning\b/i.test(text) || h === 0
        ? "am"
        : "";
  return (
    (h % 12 || 12) +
    ":" +
    String(m).padStart(2, "0") +
    (meridiem ? " " + meridiem : "")
  );
}
const timeMention = (text) => Boolean(clockTime(text)) || humanTime.test(text);
const sameTime = (a, b) =>
  a.replace(/ (am|pm)$/, "") === b.replace(/ (am|pm)$/, "") &&
  !(
    (a.endsWith(" am") && b.endsWith(" pm")) ||
    (a.endsWith(" pm") && b.endsWith(" am"))
  );
const formatTime = (time) => time.replace(":00", "");

function scheduleSteps(c) {
  return [
    checkpoint(
      "เสนอเวลา",
      c.open,
      "เสนอเวลาเป็นภาษาอังกฤษ เช่น เริ่มด้วย How about…?",
      "How about two thirty?",
      (t) => Boolean(clockTime(t)),
    ),
    checkpoint(
      "ตอบเมื่ออีกฝ่ายขอเปลี่ยนเวลา",
      "",
      "ตอบรับเวลาที่ได้ยิน หรือบอกว่าไม่ว่างแล้วเสนอเวลาอื่น",
      "That works for me.",
      () => false,
    ),
    checkpoint(
      "ยืนยันเวลาที่ตกลงกัน",
      "",
      "ทวนเวลาที่ตกลงกันออกเสียงอีกครั้ง",
      "",
      () => false,
    ),
  ];
}
function qaSteps(c) {
  return [
    checkpoint(
      "บอกผลที่เกิดขึ้น",
      c.open,
      "บอกว่าทดสอบอะไรและเกิดอะไรขึ้น",
      c.example,
      (t) =>
        /\b(fail\w*|pass\w*|work\w*|broken|bug|error|crash\w*|stuck|issue|problem|blank|stop\w*|slow|success\w*|fix\w*|unable|can't|cannot|couldn't|doesn't|didn't|won't|nothing happened|is down|went well)\b/.test(
          t,
        ),
    ),
    checkpoint(
      "ระบุขอบเขตของปัญหา",
      "",
      "บอกว่าเกิดบนมือถือ คอมพิวเตอร์ หรือทั้งสองอย่าง",
      "It only happens on my phone.",
      (t) => device(t) !== "",
    ),
    checkpoint(
      "บอกขั้นตอนถัดไป",
      "",
      "บอกสิ่งที่จะทำ หรือขอให้เพื่อนช่วย",
      "I will test it again after lunch.",
      (t) =>
        /\b(retest|test|check|try|report|ask|send|share|fix|look|investigate|update|tell|need help|help me|take a look|wait for)\b/.test(
          t,
        ) &&
        (nextAction.test(t) ||
          timeMention(t) ||
          /\b(help me|need help)\b/.test(t)),
    ),
  ];
}
function device(text) {
  const phone = /\b(phone|mobile|iphone|android|tablet|ipad)\b/i.test(text);
  const computer = /\b(computer|desktop|laptop|mac|windows|pc|browser)\b/i.test(
    text,
  );
  if ((phone && computer) || /\b(both|all devices)\b/i.test(text))
    return "devices";
  return phone ? "phone" : computer ? "computer" : "";
}

// Prompts, examples and acceptance for ordinary topic-specific three-turn dialogues.
const records = [
  [
    "lunch",
    1,
    "daily",
    "นัดเพื่อนกินข้าว",
    "Lunch plans",
    "ตกลงเวลานัดกับเพื่อน แล้วทวนเวลาสุดท้าย",
    "schedule",
  ],
  [
    "test-slot",
    1,
    "work",
    "นัดเวลาทดสอบ",
    "Book a test slot",
    "นัดเวลาให้เพื่อนร่วมทีมมาทดสอบด้วยกัน",
    "schedule",
  ],
  [
    "change-plans",
    2,
    "daily",
    "เลื่อนนัดกับเพื่อน",
    "Change of plans",
    "หาเวลาใหม่เมื่อแผนเดิมใช้ไม่ได้",
    "schedule",
  ],
  [
    "move-meeting",
    2,
    "work",
    "ขยับเวลาประชุม",
    "Move a meeting",
    "ตกลงเวลาใหม่ให้ทีมเมื่อประชุมชนกัน",
    "schedule",
  ],
  [
    "weekend",
    3,
    "daily",
    "คุยเรื่องวันหยุด",
    "Weekend catch-up",
    "เล่ากิจกรรมเมื่อวันหยุดแล้วถามคู่สนทนากลับ",
    "weekend",
  ],
  [
    "small-talk",
    3,
    "work",
    "คุยก่อนประชุม",
    "Before the meeting",
    "เริ่มคุยกับเพื่อนร่วมทีมแล้วถามต่อจากคำตอบ",
    "smalltalk",
  ],
  [
    "yesterday",
    4,
    "daily",
    "เมื่อวานกับวันนี้",
    "Yesterday and today",
    "เล่าหนึ่งเรื่องจากเมื่อวานและแผนของวันนี้",
    "yesterday",
  ],
  [
    "qa-update",
    4,
    "work",
    "อัปเดตงาน QA",
    "QA stand-up",
    "บอกผลทดสอบ ระบุอุปกรณ์ และตกลงสิ่งที่จะทำต่อ",
    "qa",
  ],
  [
    "wrong-order",
    5,
    "daily",
    "อาหารที่ได้ไม่ตรง",
    "Fix an order",
    "แจ้งสิ่งที่ได้ผิดและตกลงวิธีแก้กับพนักงาน",
    "order",
  ],
  [
    "bug-report",
    5,
    "work",
    "รายงานบั๊ก",
    "Report a bug",
    "อธิบายสิ่งที่คาด สิ่งที่เกิด และขั้นตอนให้เพื่อนลองซ้ำ",
    "bug",
  ],
  [
    "booking",
    6,
    "daily",
    "เช็กรายละเอียดการจอง",
    "Check a booking",
    "ขอข้อมูลที่ขาดและยืนยันรายละเอียดการจอง",
    "booking",
  ],
  [
    "requirement",
    6,
    "work",
    "ถามให้เข้าใจตรงกัน",
    "Clarify a requirement",
    "ถามพฤติกรรมที่ทีมคาดไว้แล้วทวนความเข้าใจ",
    "requirement",
  ],
  [
    "travel",
    7,
    "daily",
    "ขอความช่วยเหลือระหว่างเดินทาง",
    "Travel delay",
    "อธิบายการเดินทางที่ติดขัดแล้วขอความช่วยเหลือ",
    "travel",
  ],
  [
    "blocked",
    7,
    "work",
    "ขอความช่วยเหลือเมื่องานติด",
    "Unblock a test",
    "อธิบายสิ่งที่ขาดและขอความช่วยเหลือที่ชัดเจน",
    "blocked",
  ],
  [
    "alternative",
    8,
    "daily",
    "ตกลงแผนสำรอง",
    "Make a new plan",
    "เสนอทางเลือกเมื่อต้องเปลี่ยนแผนเดิมและยืนยันรายละเอียด",
    "alternative",
  ],
  [
    "next-steps",
    8,
    "work",
    "ตกลงงานหลังการทดสอบ",
    "Agree next steps",
    "บอกผลทดสอบ ตอบคำถาม แล้วตกลงขั้นต่อไป",
    "qa",
  ],
];
const contexts = {
  lunch: [
    ["lunch on Monday", "coffee on Wednesday"],
    [
      "brunch on Saturday",
      "tea on Sunday",
      "a café visit on Thursday",
      "a meal after class on Tuesday",
    ],
  ],
  "test-slot": [
    ["the login test on Tuesday", "the search test on Friday"],
    ["the checkout test on Wednesday", "the tablet test on Thursday"],
  ],
  "change-plans": [
    ["our dinner on Tuesday", "our walk on Saturday"],
    ["our picnic on Sunday", "our shopping trip on Friday"],
  ],
  "move-meeting": [
    ["our team meeting on Monday", "our planning call on Thursday"],
    ["our demo on Friday", "our review meeting on Tuesday"],
  ],
  "qa-update": [
    ["login", "search"],
    ["checkout", "upload", "notifications", "password reset"],
  ],
  "next-steps": [
    ["payment", "profile"],
    ["booking", "export"],
  ],
};
const topicSets = {
  weekend: [
    ["last weekend", "on your day off"],
    ["on your last holiday", "last Saturday"],
  ],
  smalltalk: [
    ["this morning", "on the way here"],
    ["after work yesterday", "at the weekend"],
  ],
  yesterday: [
    ["yesterday", "last night"],
    ["on Monday", "on your last day off"],
  ],
  order: [
    ["rice", "noodles"],
    ["soup", "salad"],
  ],
  bug: [
    ["Save", "Search"],
    ["Export", "Upload"],
  ],
  booking: [
    ["dinner", "lunch"],
    ["a table for breakfast", "afternoon tea"],
  ],
  requirement: [
    ["the email field", "the name field"],
    ["the phone field", "the address field"],
  ],
  travel: [
    ["bus", "train"],
    ["flight", "ferry"],
  ],
  blocked: [
    ["the test account", "the sample file"],
    ["the test device", "the build"],
  ],
  alternative: [
    ["the park", "the pool"],
    ["the cinema", "the café"],
  ],
};
function genericSteps(kind, topic, v) {
  const cp = checkpoint;
  const match = (re) => (t) => re.test(t);
  const generalAction =
    /\b(went|met|visited|played|cooked|watched|stayed|walked|worked|studied|slept|read|ran|ate|saw|did|was|had|shopped|bought|talked|took|made|relaxed|helped|spent|travelled|traveled|swam|got|drove|drank|finished|cleaned|learned|learnt|listened|joined|tested|fixed|woke|rode|hiked|enjoyed|rested|home|shopping|hiking|meeting)\b/;
  if (kind === "weekend" || kind === "smalltalk")
    return [
      cp(
        "เล่าเรื่องของตัวเอง",
        "What did you do " + topic + "?",
        "บอกกิจกรรมหนึ่งอย่างที่ทำไปแล้ว",
        "I went to the park with my sister.",
        match(generalAction),
      ),
      cp(
        "บอกรายละเอียดเพิ่ม",
        "How was it?",
        "บอกความรู้สึกหรือรายละเอียดสั้น ๆ",
        "It was fun, but I was tired.",
        match(
          /\b(fun|great|good|bad|fine|lovely|nice|busy|tired|exciting|interesting|boring|bored|hard|happy|difficult|easy|beautiful|quiet|okay|ok|relax\w*|enjoy\w*|because|amazing|hot|cold|stress\w*|long|crowded|late|fast|slow)\b/,
        ),
      ),
      cp(
        "ถามคู่สนทนากลับ",
        v % 2
          ? "I visited my family. What would you like to ask me?"
          : "I went to a night market. What would you like to ask me?",
        "ถามต่อเกี่ยวกับสิ่งที่อีกฝ่ายเล่า",
        "Who did you go with?",
        (t) => question.test(t) && t.split(" ").length > 1,
      ),
    ];
  if (kind === "yesterday")
    return [
      cp(
        "เล่าสิ่งที่ทำแล้ว",
        "What did you do " + topic + "?",
        "เล่ากิจกรรมหนึ่งอย่างที่ผ่านมา",
        "I worked at home.",
        match(generalAction),
      ),
      cp(
        "บอกแผนวันนี้",
        "What are you doing today?",
        "ระบุกิจกรรมที่จะทำ",
        "I am going to meet a friend.",
        match(
          /\b(go\w*|meet\w*|cook\w*|shop\w*|work\w*|watch\w*|study\w*|stay\w*|play\w*|visit\w*|read\w*|rest\w*|test\w*|clean\w*|finish\w*|take|help|relax\w*|run\w*)\b/,
        ),
      ),
      cp(
        "ระบุช่วงเวลา",
        "When will you do that?",
        "บอกเวลาโดยประมาณได้",
        "After lunch today.",
        timeMention,
      ),
    ];
  if (kind === "order")
    return [
      cp(
        "บอกสิ่งที่สั่งไว้",
        "Hello! I brought the wrong dish. What did you order?",
        "บอกชื่ออาหารที่คุณตั้งใจสั่ง",
        "I ordered " + topic + ".",
        match(
          /\b(rice|noodles|soup|salad|beef|chicken|pork|fish|tea|coffee|sandwich|pizza|pasta|burger|curry|water|vegetable\w*|egg\w*|juice|dessert|cake|ordered|wanted)\b/,
        ),
      ),
      cp(
        "เลือกวิธีแก้",
        "Would you like a fresh dish or a refund?",
        "เลือกทำใหม่หรือขอเงินคืน",
        "A fresh dish, please.",
        match(
          /\b(fresh|new|another|replace\w*|refund|money|back|change|cook|order|cancel|instead|dish)\b/,
        ),
      ),
      cp(
        "ยืนยันทางเลือก",
        "I can do that now. Is there anything else?",
        "ถ้าครบแล้วบอกได้เลย",
        "No, thank you.",
        match(
          /\b(no|thank\w*|nothing|that.s all|also|yes|could|please|that.s it)\b/,
        ),
      ),
    ];
  if (kind === "bug")
    return [
      cp(
        "บอกผลที่คาดหวัง",
        "When you press " + topic + ", what should happen?",
        "สิ่งที่ควรเกิดหลังจากกดปุ่ม",
        "It should show a success message.",
        match(/\b(should|expect\w*|supposed|normally|need\w* to|must)\b/),
      ),
      cp(
        "บอกสิ่งที่เกิดจริง",
        "What actually happens instead?",
        "บอกข้อความหรือสิ่งที่เห็น",
        "The screen goes blank.",
        match(
          /\b(error|blank|empty|crash\w*|fail\w*|nothing|stuck|stop\w*|froze|freez\w*|doesn.t|cannot|can.t|won.t|slow|wrong|shows?|see|disappear\w*)\b/,
        ),
      ),
      cp(
        "บอกขั้นตอนให้ทำซ้ำ",
        "How can I see the problem myself?",
        "แนะนำขั้นตอนเริ่มต้นให้เพื่อนทำตาม",
        "Open the page and press " + topic + ".",
        match(
          /\b(open|click|tap|press|enter|type|log|select|choose|go|try|start|sign|use)\b/,
        ),
      ),
    ];
  if (kind === "booking") {
    const day = v % 2 ? "Friday" : "Sunday",
      time = v % 2 ? "one" : "nine";
    return [
      cp(
        "ขอข้อมูลที่ขาด",
        "You booked " + topic + ". What would you like to check?",
        "ถามวันหรือเวลาของการจอง",
        "What day is my booking?",
        (t) =>
          question.test(t) &&
          /\b(day|date|when|time|what about my booking)\b/.test(t),
      ),
      cp(
        "ทวนวันหรือเวลา",
        "It is on " +
          day +
          " at " +
          time +
          ". Can you confirm the day or time?",
        "ทวนข้อมูลหนึ่งอย่างที่ได้ยิน",
        "It is on " + day + ".",
        (t) =>
          t.includes(day.toLowerCase()) ||
          sameTime(clockTime(t), clockTime(time)),
      ),
      cp(
        "บอกจำนวนคน",
        "How many people will come?",
        "บอกจำนวนคน",
        "There will be two of us.",
        match(
          /\b([1-9]|one|two|three|four|five|six|seven|eight|nine|ten|just me|myself)\b/,
        ),
      ),
    ];
  }
  if (kind === "requirement")
    return [
      cp(
        "ถามถึงกติกา",
        "We are changing " + topic + ". What would you like to check?",
        "ถามว่าช่องนี้จำเป็นไหม",
        "Is it required?",
        (t) =>
          question.test(t) &&
          /\b(required|optional|empty|blank|fill|mandatory|enter|need|happen|work|skip|rule)\b/.test(
            t,
          ),
      ),
      cp(
        "ทวนความเข้าใจ",
        "Users can leave it empty. What does that mean for the test?",
        "ทวนว่าผู้ใช้กรอกหรือเว้นว่างได้",
        "The field is optional.",
        match(
          /\b(optional|empty|blank|skip|not required|don.t need|leave it|not mandatory)\b/,
        ),
      ),
      cp(
        "บอกสิ่งที่จะทดสอบ",
        "What will you test first?",
        "บอกสิ่งที่จะลองทำ",
        "I will submit the form with an empty field.",
        match(
          /\b(test|submit|enter|leave|try|save|check|type|fill|skip|press|click)\b/,
        ),
      ),
    ];
  if (kind === "travel")
    return [
      cp(
        "บอกปัญหา",
        "What happened to your " + topic + "?",
        "บอกว่าช้า พลาด หรือถูกยกเลิก",
        "I missed it.",
        match(
          /\b(miss\w*|late|delay\w*|cancel\w*|broke|broken|early|left|lost|stuck|didn.t|never|gone|stopped)\b/,
        ),
      ),
      cp(
        "ขอความช่วยเหลือ",
        "What do you need me to do?",
        "ขอให้อีกฝ่ายช่วยหาเส้นทางหรือตั๋ว",
        "Could you help me find another ticket?",
        (t) =>
          question.test(t) ||
          /\b(help|need|please|find|book|call|ticket|show)\b/.test(t),
      ),
      cp(
        "ยืนยันขั้นตอนถัดไป",
        "Meet me at the ticket office. Where will we meet?",
        "ทวนสถานที่ที่ได้ยิน",
        "At the ticket office.",
        match(/\b(ticket office|ticket counter|ticket desk|ticket booth)\b/),
      ),
    ];
  if (kind === "blocked")
    return [
      cp(
        "บอกสิ่งที่ขาด",
        "How is the test going? What are you waiting for?",
        "บอกสิ่งที่ยังไม่มี",
        "I need " + topic + ".",
        match(
          /\b(account|file|device|build|data|access|permission|password|release|login|environment|approval|fix|help)\b/,
        ),
      ),
      cp(
        "ขอความช่วยเหลือเฉพาะจุด",
        "What should I do to help?",
        "ขอให้เพื่อนทำสิ่งหนึ่ง เช่น ส่งไฟล์หรือให้สิทธิ์",
        "Please send me the details.",
        match(
          /\b(send|share|give|create|check|ask|reset|fix|grant|add|update|approve|find|unlock|upload|provide|help me get)\b/,
        ),
      ),
      cp(
        "ตกลงกำหนดเวลา",
        "When do you need it?",
        "ระบุเวลา วันที่ หรือช่วงเวลา",
        "By tomorrow morning.",
        timeMention,
      ),
    ];
  return [
    cp(
      "เสนอทางเลือก",
      "We cannot go to " + topic + " today. What else could we do?",
      "เสนออีกสถานที่หรือกิจกรรม",
      "Let’s go to the library.",
      match(
        /\b(go|meet|walk|watch|try|visit|eat|stay|play|how about|could|instead|library|mall|market|cafe|cinema|restaurant|home|park|museum)\b/,
      ),
    ),
    cp(
      "เสนอเวลา",
      "That sounds fun. What time should we meet?",
      "บอกเวลานัด",
      "How about four?",
      (t) => Boolean(clockTime(t)),
    ),
    cp(
      "ยืนยันจุดนัด",
      "Meet me at the main entrance. Where will you wait?",
      "ยืนยันว่าจะรอตรงไหน",
      "At the main entrance.",
      match(
        /\b(entrance|front door|main door|front gate|main gate|outside the door)\b/,
      ),
    ),
  ];
}
function exercise(record, assessment, variant) {
  const [id, , , , , mission, kind] = record;
  const pool = (contexts[id] || topicSets[kind])[assessment ? 1 : 0];
  const topic = pool[variant % pool.length];
  if (kind === "schedule") {
    const changed = id === "change-plans" || id === "move-meeting";
    const open = changed
      ? "I need to move " + topic + ". What new time works for you?"
      : "Let’s plan " + topic + ". What time works for you?";
    return {
      mission: mission + " • " + topic,
      steps: scheduleSteps({ open }),
      topic,
    };
  }
  if (kind === "qa") {
    return {
      mission: mission + " • " + topic + " test",
      steps: qaSteps({
        open: "How did the " + topic + " test go?",
        example: "The " + topic + " test failed.",
      }),
      topic,
    };
  }
  const extra =
    kind === "order"
      ? " • You ordered " + topic + "."
      : kind === "blocked"
        ? " • You need " + topic + "."
        : "";
  return {
    mission: mission + extra,
    steps: genericSteps(kind, topic, variant + (assessment ? 1 : 0)),
    topic,
  };
}
export const lessons = records.map((record) => {
  const [id, week, category, title, englishTitle, mission] = record;
  const { steps } = exercise(record, false, 0);
  return {
    id,
    week,
    category,
    title,
    englishTitle,
    mission,
    phrases: steps.map((s) => s.example).filter(Boolean),
  };
});
function checkpointFor(state) {
  return exercise(
    records.find((r) => r[0] === state.id),
    state.assessment,
    state.variant,
  ).steps[state.turn - 1];
}
function present(state, patch = {}) {
  const s = { ...state, ...patch };
  if (s.done) return { ...s, hint: "", example: "" };
  const step = checkpointFor(s);
  let example = step.example;
  if (s.kind === "schedule" && s.turn === 3)
    example = "See you at " + formatTime(s.agreedTime) + ".";
  return {
    ...s,
    prompt: patch.prompt || step.ask,
    hint: s.assessment ? "" : step.hint,
    example: s.assessment ? "" : example,
  };
}
export function createSession(id, { assessment = false, variant = 0 } = {}) {
  const record = records.find((r) => r[0] === id);
  if (!record) throw new Error("Unknown lesson: " + id);
  variant = Number.isSafeInteger(variant) ? Math.abs(variant) : 0;
  const { mission, topic } = exercise(record, assessment, variant);
  return present({
    id,
    assessment,
    variant,
    mission,
    topic,
    kind: record[6],
    turn: 1,
    done: false,
    retries: 0,
    notes: [],
    evidence: ["", "", ""],
    agreedTime: "",
    offer: "",
    device: "",
    started: true,
  });
}
function retry(s, prompt, correction) {
  return present(s, {
    prompt,
    retries: s.retries + 1,
    notes: correction ? [...s.notes, correction] : s.notes,
  });
}
function advance(s, raw, prompt, update = {}) {
  const evidence = s.evidence.slice();
  evidence[s.turn - 1] = raw;
  if (s.turn === 3)
    return present(s, {
      ...update,
      evidence,
      done: true,
      prompt: prompt || "Thanks! That settles it.",
    });
  return present(s, {
    ...update,
    evidence,
    turn: s.turn + 1,
    prompt,
    retries: 0,
  });
}
function respondSchedule(s, t, raw) {
  // Extract the offered time after a change of plan (“I can't do two, but how about four?”).
  const clauses = t
    .replace(/[.!?;,]+$/g, "")
    .split(
      /\b(?:but|instead|how about|what about|can we|could we|rather|i(?:'m| am) free at|available at)\b|[.!?;,]/,
    );
  const proposed = clauses.length > 1 ? clockTime(clauses.at(-1)) : "";
  const time = proposed || clockTime(t);
  const declining =
    negative.test(t) &&
    !/\b(no problem|not a problem|not bad|why not|can't wait)\b/.test(t);
  if (s.turn === 1) {
    if (!time || (declining && !proposed))
      return retry(
        s,
        "What time are you free? Please suggest a time.",
        "ลองบอกเวลาที่คุณว่าง เช่น “I’m free at two.”",
      );
    const offers = s.assessment
      ? ["4:15", "11:30", "3:50", "12:45"]
      : ["3:30", "1:15", "4:00"];
    const offer = offers[s.variant % offers.length];
    const alternative = sameTime(offer, time)
      ? offers[(s.variant + 1) % offers.length]
      : offer;
    return advance(
      s,
      raw,
      "I can’t make it at " +
        formatTime(time) +
        ". Does " +
        formatTime(alternative) +
        " work?",
      { offer: alternative },
    );
  }
  if (s.turn === 2) {
    const counter = time && !sameTime(time, s.offer);
    if (declining && (!counter || !proposed))
      return retry(
        s,
        "Okay. Can you suggest a different time that works for you?",
        "ถ้าเวลานั้นไม่ได้ ลองบอกเวลาที่คุณสะดวกแทน",
      );
    if (!time && !confirmWords.test(t) && !/\b(no problem|why not)\b/.test(t))
      return retry(
        s,
        "Can you make it at " +
          formatTime(s.offer) +
          ", or would you prefer another time?",
        "ลองตอบรับหรือเสนอเวลาอื่น",
      );
    const agreed = time || s.offer;
    return advance(
      s,
      raw,
      "I have written down " +
        formatTime(agreed) +
        ". Can you confirm the final time?",
      { agreedTime: agreed },
    );
  }
  if (declining) {
    if (proposed && !sameTime(proposed, s.agreedTime))
      return present(s, {
        agreedTime: proposed,
        prompt: "Okay. Is " + formatTime(proposed) + " the final time?",
        retries: 0,
      });
    return present(s, {
      turn: 2,
      offer: s.agreedTime,
      prompt: "Let’s change it. What time would be better?",
      retries: 0,
    });
  }
  if (!time || !sameTime(time, s.agreedTime))
    return retry(
      s,
      "I have " +
        formatTime(s.agreedTime) +
        " on my calendar. What time do you have?",
      "ลองฟังและทวนเวลาที่ตกลงกันทั้งชั่วโมงและนาที",
    );
  return advance(s, raw, "Great. See you at " + formatTime(s.agreedTime) + "!");
}
function respondQA(s, t, raw) {
  const step = checkpointFor(s);
  if (!step.match(t)) {
    const missing = [
      "Tell me what happened. Did the test pass, or was there a problem?",
      "Was that on a phone, on a computer, or on both?",
      "What will you do next, or what help do you need?",
    ];
    return retry(s, missing[s.turn - 1], step.hint);
  }
  if (s.turn === 1) {
    const d = device(t);
    if (d) {
      // An answer may already cover two goals. Preserve its evidence and move on.
      const examined = advance(s, raw, "Was that on a phone or a computer?");
      return advance(
        examined,
        raw,
        "Thanks for the details. What will you do next?",
        { device: d },
      );
    }
    return advance(s, raw, "Was that on a phone, on a computer, or on both?");
  }
  if (s.turn === 2)
    return advance(s, raw, "Thanks. What will you do next?", {
      device: device(t),
    });
  return advance(s, raw, "Thanks for the update. I know what happens next.");
}
export function respond(state, text) {
  if (state.done) return state;
  const raw = String(text || "")
    .trim()
    .slice(0, 1000);
  const t = raw.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  if (requestRepeat.test(t) || t === "again" || t === "sorry?" || t === "sorry")
    return present(state, { prompt: state.prompt });
  if (state.kind === "schedule" && /\bdid you say\b/.test(t)) {
    const time = state.turn === 2 ? state.offer : state.agreedTime;
    return present(state, {
      prompt: time
        ? "The time I said was " +
          formatTime(time) +
          ". " +
          (state.turn === 2
            ? "Does that work for you?"
            : "Can you confirm the final time?")
        : state.prompt,
    });
  }
  if (!/[a-z]/i.test(t) && !/\d/.test(t))
    return retry(
      state,
      "Could you try that in English? " + checkpointFor(state).ask,
    );
  if (state.kind === "schedule") return respondSchedule(state, t, raw);
  if (state.kind === "qa") return respondQA(state, t, raw);
  const step = checkpointFor(state);
  if (!step.match(t)) return retry(state, step.ask, step.hint);
  if (
    (state.kind === "weekend" || state.kind === "smalltalk") &&
    state.turn === 3
  ) {
    let reply = "It was lovely. Thanks for asking!";
    if (/\b(who|with whom)\b/.test(t))
      reply = "I went with my sister. Thanks for asking!";
    else if (/\b(when|what time)\b/.test(t))
      reply = "I went on Saturday morning. Thanks for asking!";
    else if (/\b(where|which)\b/.test(t))
      reply = "It was near the river. Thanks for asking!";
    return advance(state, raw, reply);
  }
  const closing = state.turn === 3 ? "Thanks. That’s clear!" : "";
  return advance(state, raw, closing);
}
export function summarize(s) {
  const record = records.find((r) => r[0] === s.id);
  const { steps } = exercise(record, s.assessment, s.variant);
  const items = steps.map((step, i) => ({
    label: step.label,
    met: Boolean(s.evidence[i]),
    evidence: s.evidence[i] || "",
  }));
  const missing = items.findIndex((item) => !item.met);
  const tip =
    s.notes.at(-1) ||
    (missing >= 0
      ? steps[missing].hint
      : "ครั้งต่อไปลองเปลี่ยนรายละเอียดหนึ่งอย่าง แล้วคุยให้จบอีกครั้ง");
  const phrase =
    s.kind === "schedule" && s.agreedTime
      ? "See you at " + formatTime(s.agreedTime) + "."
      : steps[missing >= 0 ? missing : 0].example;
  return { items, tip, phrase };
}
