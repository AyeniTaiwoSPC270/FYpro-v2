// More guides that each answer one question. Same shape as in guides.js.
// The running example (traders in Mushin market) is made up, and says so where it matters.
// Its Chapter Four numbers are worked out by code, so a table can never disagree with itself.

const percent = (part, whole) => (100 * part / whole).toFixed(1)

export const SAVES = [['Daily', 64], ['Weekly', 126], ['Monthly', 48], ['Never', 29]]
export const AGREES = [['Strongly agree', 5, 90], ['Agree', 4, 102], ['Undecided', 3, 25], ['Disagree', 2, 32], ['Strongly disagree', 1, 18]]
// Rows: uses mobile money, does not. Columns: saves daily or weekly, saves less often or never.
export const CROSSED = [[118, 32], [72, 45]]

export const total = rows => rows.reduce((sum, row) => sum + row.at(-1), 0)
export const meanScore = rows => rows.reduce((sum, [, score, n]) => sum + score * n, 0) / total(rows)
export function chiSquare(table) {
  const rows = table.map(r => r[0] + r[1])
  const cols = [0, 1].map(j => table[0][j] + table[1][j])
  const all = rows[0] + rows[1]
  return table.reduce((sum, r, i) => sum + r.reduce((s, seen, j) => s + (seen - rows[i] * cols[j] / all) ** 2 / (rows[i] * cols[j] / all), 0), 0)
}
const PEOPLE = total(SAVES)

export const CHAPTER_GUIDES = [
  {
    slug: 'how-to-start',
    name: 'How to start your final year project',
    published: '2026-12-27', updated: '2026-12-27',
    answer: 'Find out your department’s rules and dates first. Then choose a topic small enough to finish, meet your supervisor with two or three ideas, write the proposal, and plan backwards from your submission date. Collect data only after your supervisor approves your method and questions.',
    who: 'Every department, if you have not started or have only a rough idea.',
    summary: 'The order to do things in, how to plan your time, what goes into a proposal and how to work with your supervisor.',
    note: 'Departments differ. Where your handbook, coordinator or supervisor says something different from this page, follow them.',
    next: 'Have a topic idea? FYPro can check it and point out what is wrong before your supervisor sees it.',
    related: ['choosing-a-topic', 'statement-of-the-problem', 'supervisor-corrections'],
    parts: [
      {
        id: 'first', title: 'Find these out in your first week',
        text: 'Ask your project coordinator, your supervisor or a student who finished last year.',
        points: [
          'When the proposal, the chapters and the final copy are due, and roughly when defences hold.',
          'The format: chapters, page setup, referencing style and any limit on length. Ask for the departmental guide if there is one.',
          'What needs approval before you collect data, such as an ethics letter or a letter of introduction. These can take weeks.',
          'What your department says about AI, and how your work will be checked.',
          'Whether you work alone or in a group, and who does what if it is a group.',
        ],
      },
      {
        id: 'order', title: 'The order to do things in',
        text: 'Most projects follow these steps. Your supervisor may want some of them at the same time.',
        table: [
          ['Step', 'What you do', 'You can move on when'],
          ['1. Topic', 'Narrow an idea to something you can measure, build or test.', 'Your supervisor accepts it.'],
          ['2. Reading', 'Find studies close to yours and note what they did and found.', 'You can say what is missing.'],
          ['3. Proposal', 'Write the problem, objectives and method.', 'It is approved.'],
          ['4. Data or build', 'Run the survey, experiment or system you planned.', 'You have results you can show.'],
          ['5. Writing up', 'Report results, discuss them and conclude.', 'Every objective has an answer.'],
          ['6. Corrections', 'Fix what your supervisor marks, then check the format.', 'You are told to print.'],
          ['7. Defence', 'Prepare slides and practise answering questions aloud.', 'You can explain every page.'],
        ],
      },
      {
        id: 'time', title: 'Plan your time backwards',
        text: 'Start from the date you must submit and work back to today. The waiting is what catches people: approval, replies from respondents and your supervisor’s reading time.',
        points: [
          'Write the submission date first, then the date you need the last corrections back, then the date each chapter must be sent.',
          'Ask your supervisor how long they usually take to read a chapter, and add that after every chapter you send.',
          'Keep writing while you wait. Chapter Two can grow while your questionnaire is being checked.',
          'Leave some weeks free near the end. Something will run late.',
        ],
        example: {
          title: 'A plan for 20 weeks, to stretch or shrink',
          lines: [
            'Weeks 1 to 2: rules, dates and topic approval.',
            'Weeks 3 to 7: reading and the proposal.',
            'Weeks 8 to 9: approval and testing your questionnaire or design.',
            'Weeks 10 to 13: collecting data or building.',
            'Weeks 14 to 17: results, discussion and conclusion.',
            'Weeks 18 to 20: corrections, format, slides and practice.',
          ],
        },
      },
      {
        id: 'proposal', title: 'What goes into a proposal',
        text: 'In many departments the proposal is the first three chapters written in the future tense. Others want a few pages. Ask which before you write.',
        points: [
          'A title that names what you are studying, among whom or on what, and where.',
          'The background and the problem: what is wrong or unknown, with a source for each claim.',
          'The aim, objectives and research questions or hypotheses, matching one another.',
          'A short review of the closest studies and what they left out.',
          'The method: design, population or materials, sample, instrument and how you will analyse it.',
          'The scope, a simple timeline and your references.',
        ],
        example: {
          title: 'Check before you send it',
          lines: [
            'Can you get the data with your own money and time?',
            'Does every objective have a method that answers it?',
            'Can you explain why each choice was made?',
          ],
        },
      },
      {
        id: 'supervisor', title: 'Working with your supervisor',
        points: [
          'Go to the first meeting with two or three topic ideas, each with one line on why it matters and how you would do it.',
          'Ask how they want work sent, how often to report and how they give corrections.',
          'Write down what is agreed and send a short message confirming it.',
          'Send one clear thing at a time, and say what you want them to look at.',
          'If they are hard to reach, keep your messages and tell the project coordinator early, politely.',
        ],
        example: {
          title: 'A first message you can adapt',
          lines: [
            '“Good morning, sir. My name is [your name], matric number [number], and I have been assigned to you for my project.',
            'I have three topic ideas and would be grateful for your advice. When may I come to see you?”',
          ],
        },
      },
      {
        id: 'mistakes', title: 'Mistakes that cost weeks',
        points: [
          'Choosing a topic before checking that you can get the data.',
          'Collecting data before the questionnaire or method is approved.',
          'Leaving the reference list until the end. Record each source the day you read it.',
          'Keeping one copy of your work. Save it in two places.',
          'Waiting for a perfect Chapter One before reading for Chapter Two.',
        ],
      },
    ],
  },
  {
    slug: 'choosing-a-topic',
    name: 'How to choose a final year project topic',
    title: 'How to choose a final year project topic',
    published: '2026-12-25', updated: '2026-12-25',
    who: 'Every department, before you submit your topics.',
    summary: 'Five checks for any topic, how to turn a wide idea into a title, and what to do when your supervisor rejects it.',
    answer: 'Choose a problem you can name, in a place or group you can reach, with something you can measure in the time you have. Check that at least ten recent studies are close to it, and that none of them is the same topic in the same place. Then write it as one title: what you are studying, among whom, and where.',
    note: 'Some departments give out topics, or want three to choose from. Ask what yours expects before you start.',
    next: 'FYPro checks if your topic is too broad, overdone or hard to collect data for. Three checks are free.',
    related: ['statement-of-the-problem', 'chapter-two-literature-review', 'using-ai'],
    parts: [
      {
        id: 'checks', title: 'Five checks for any topic',
        text: 'A topic that fails one of these can often be repaired. A topic that fails three should be replaced.',
        table: [
          ['Check', 'Ask yourself', 'If the answer is no'],
          ['Problem', 'Who has this problem, and what does it cost them?', 'You have a subject, not a topic. Look for what goes wrong in it.'],
          ['Access', 'Can I reach these people, records or machines?', 'Change the place or the group before you change the subject.'],
          ['Measure', 'What will I count, test, build or ask about?', 'Replace the big word with something smaller that shows it.'],
          ['Time and money', 'Can I finish the data collection in about a month?', 'Cut the area, the period or the number of things you compare.'],
          ['Gap', 'What will people know that they did not know before?', 'Change the place, group, period, method or material, and say why that matters.'],
        ],
      },
      {
        id: 'ideas', title: 'Where to find ideas',
        points: [
          'The last page of recent projects and papers. “Suggestions for further study” is a list of topics someone has already defended.',
          'Your industrial training or a place you have worked. You know what goes wrong there and who to ask.',
          'Courses you did well in, and lecturers whose work you like. A supervisor helps more with a subject they know.',
          'Something that changed recently: a new policy, price, tool or rule. Ask what it did to one group of people.',
          'Do not pick a title from a list of free topics and stop there. Many other students have the same list.',
        ],
      },
      {
        id: 'narrow', title: 'Turn a wide idea into a topic',
        text: 'Answer four questions in order: about what, among whom, where, and what about it? Stop when you can say who you would speak to on Monday morning.',
        example: {
          title: 'From an idea to a title',
          lines: [
            'Idea: mobile money.',
            'Among whom? Market traders.',
            'Where? Mushin market, Lagos, because the market association keeps a register.',
            'What about it? Whether using it changes how they save.',
            'Title: “Effect of mobile money use on the savings habits of traders in Mushin market, Lagos.”',
          ],
        },
      },
      {
        id: 'patterns', title: 'Title patterns that work',
        text: 'Use the pattern, not the example. Fill it with your own problem and place.',
        table: [
          ['Kind of project', 'Pattern', 'Example'],
          ['Survey', 'Effect of X on Y among Z', 'Effect of delivery apps on the sales of food vendors in Yaba'],
          ['Published figures', 'X and Y in Nigeria, from one year to another', 'Exchange rate and food prices in Nigeria, 2010 to 2025'],
          ['Case study', 'How one organisation handles X', 'How a teaching hospital handles missed clinic appointments'],
          ['System', 'Design and implementation of X for Z', 'Design and implementation of an offline appointment system for a student clinic'],
          ['Laboratory', 'Effect of X on the properties of Y', 'Effect of rice husk ash on the compressive strength of concrete'],
        ],
        points: ['Keep the title under about 20 words. Leave out “a critical analysis of” and “an investigation into”, unless your department asks for them.'],
      },
      {
        id: 'sources', title: 'Check the literature before you submit',
        points: [
          'Search Google Scholar with the two main ideas in your title. Then search again with the place.',
          'Fewer than five close studies means that Chapter Two will be hard. Widen the group or the place.',
          'Hundreds of close studies means you need a clearer angle. Read the three newest and look for what they left out.',
          'If you find your exact title, change something that matters, such as the period or the group. A new town with no reason behind it is a weak gap.',
          'Save the ten closest papers now. They are the start of your literature review.',
        ],
      },
      {
        id: 'rejected', title: 'If your supervisor rejects it',
        table: [
          ['They said', 'What to change'],
          ['“Too broad”', 'Add a place, a group and a period. Remove the second question.'],
          ['“It has been done”', 'Show the closest study and say what yours does that it did not.'],
          ['“You cannot get this data”', 'Bring proof that you can, such as a letter or a sample file. If you have none, change the group.'],
          ['“Where is the problem?”', 'Start again from who suffers and how. The title comes after.'],
          ['“Not in our field”', 'Keep the problem, but study the part of it that your department teaches.'],
        ],
        points: ['Ask one question before you leave: “Is it the subject you do not want, or the way I framed it?” The answer tells you whether to repair it or start again.'],
      },
      {
        id: 'submit', title: 'What to submit',
        points: [
          'The title.',
          'The problem in two sentences.',
          'One aim and three objectives.',
          'Where the data will come from, and how you know that you can get it.',
          'Two recent papers close to it.',
          'If they want three topics, make all three ones you would be happy to do. They may not pick your favourite.',
        ],
      },
    ],
  },
  {
    slug: 'chapter-two-literature-review',
    name: 'How to write Chapter Two: literature review',
    published: '2026-12-25', updated: '2026-12-25',
    who: 'Every department, with the usual differences for science and engineering.',
    summary: 'The conceptual, theoretical and empirical reviews explained, how to compare studies instead of listing them, and how to end with a gap.',
    answer: 'Chapter Two usually has four parts. The conceptual review defines your main terms. The theoretical framework explains your topic with one or two theories. The empirical review compares what earlier studies found. The gap says what they left out. Group studies by theme, not by author, and end every section by linking it to your own study.',
    note: 'Science and engineering departments often leave out the theoretical framework and review principles, materials and earlier results instead. Follow your handbook.',
    next: 'Search for real papers in the FYPro editor and cite them as you write. The reference list builds itself.',
    related: ['choosing-a-topic', 'chapter-three-methodology', 'supervisor-corrections'],
    sources: [
      { name: 'Davis, F. D. (1989). Perceived usefulness, perceived ease of use, and user acceptance of information technology. MIS Quarterly, 13(3), 319–340.', url: 'https://doi.org/10.2307/249008' },
      { name: 'Ajzen, I. (1991). The theory of planned behavior. Organizational Behavior and Human Decision Processes, 50(2), 179–211.', url: 'https://doi.org/10.1016/0749-5978(91)90020-T' },
      { name: 'Jensen, M. C., & Meckling, W. H. (1976). Theory of the firm: Managerial behavior, agency costs and ownership structure. Journal of Financial Economics, 3(4), 305–360.', url: 'https://doi.org/10.1016/0304-405X(76)90026-X' },
      { name: 'Barney, J. (1991). Firm resources and sustained competitive advantage. Journal of Management, 17(1), 99–120.', url: 'https://doi.org/10.1177/014920639101700108' },
    ],
    parts: [
      {
        id: 'sections', title: 'The usual sections, in order',
        table: [
          ['Section', 'What it must do', 'What it is not'],
          ['Introduction', 'Say in a few lines what the chapter covers.', 'A history of the subject'],
          ['Conceptual review', 'Define your main terms and choose the meaning you will use.', 'A list of dictionary definitions'],
          ['Theoretical framework', 'Use one or two theories to explain why your result should happen.', 'Every theory you could find'],
          ['Empirical review', 'Compare what earlier studies did and found.', 'One paragraph for each author'],
          ['Gap in the literature', 'Say what is still not known, and that your study looks at it.', 'The words “no study has been done”'],
        ],
      },
      {
        id: 'conceptual', title: 'Conceptual review',
        points: [
          'Take the main terms from your title. For “mobile money use and savings habits”, they are mobile money and savings habits.',
          'Give two or three definitions of each term, say how they differ, then say which one your study uses and why.',
          'Break the term into the parts you will measure. If savings habits means how often and how much, your questionnaire should ask about both.',
          'A simple diagram of what affects what is often called the conceptual framework. Draw your own, for your own variables.',
        ],
      },
      {
        id: 'theory', title: 'Theoretical framework',
        text: 'Choose the theory that explains your relationship, not the most famous one. Say who proposed it and when, what it claims, and what it leads you to expect in your study.',
        table: [
          ['Theory', 'What it says, in short', 'Often used for'],
          ['Technology Acceptance Model (Davis, 1989)', 'People use a tool when they find it useful and easy.', 'Apps, mobile money, e-learning'],
          ['Theory of Planned Behaviour (Ajzen, 1991)', 'Attitude, social pressure and the feeling of control shape what people intend to do.', 'Health, saving and buying choices'],
          ['Agency theory (Jensen and Meckling, 1976)', 'Managers may act for themselves instead of the owners, so owners pay to watch them.', 'Audit, boards, company performance'],
          ['Resource-based view (Barney, 1991)', 'A firm does better when it has resources that are valuable, rare and hard to copy.', 'Strategy, small business growth'],
        ],
        example: {
          title: 'Naming a theory and using it',
          lines: [
            'Weak: “This study is anchored on the Technology Acceptance Model by Davis (1989).”',
            'Better: “The Technology Acceptance Model (Davis, 1989) says that people use a tool when they find it useful and easy. If it holds here, traders who find mobile money easy should use it more often to put money aside. Questions 9 to 12 measure this.”',
          ],
        },
      },
      {
        id: 'empirical', title: 'Empirical review',
        text: 'This is where most corrections come from. The studies should speak to each other, so write about a question and bring in everybody who answered it.',
        example: {
          title: 'Listing and comparing',
          lines: [
            'Weak: “Author A (2022) studied mobile money in Ibadan. Author B (2023) studied mobile money in Kano. Author C (2024) studied mobile money in Accra.”',
            'Better: “Studies agree that traders take up mobile money quickly when bank branches are far away (Author A, 2022; Author B, 2023). They disagree on savings. Author B found that users saved more, while Author C (2024) found no difference. Author C counted only monthly savings, which may have missed small daily amounts.”',
            'The authors here are made up. Use papers you have opened and read.',
          ],
        },
        points: [
          'For each study, note the place, the year, the method, the sample size and the finding. Keep it in a table while you read.',
          'Many departments like that table at the end of the section. It also makes the gap easy to see.',
          'When two studies disagree, look at the place, the sample and what they measured. The reason is usually there.',
        ],
      },
      {
        id: 'gap', title: 'End with the gap',
        text: 'The gap is a short paragraph that follows from your review. If a reader is surprised by it, the review did not lead there.',
        table: [
          ['Kind of gap', 'How it sounds'],
          ['Place or group', 'Earlier work looked at bank customers. Market traders were left out.'],
          ['Time', 'The figures end before the change in policy.'],
          ['Method', 'Earlier studies asked people what they save. None looked at their records.'],
          ['Disagreement', 'Results differ, and nobody has tested the likely reason.'],
        ],
      },
      {
        id: 'finding', title: 'Finding and keeping papers',
        points: [
          'Start with Google Scholar. Open the three best papers, then read what they cited and who has cited them since.',
          'Read the abstract first, then the method and the results. Leave the introduction for last.',
          'Write the full reference the moment you decide to use a paper. Finding it again at the end takes hours.',
          'Ask how old a source may be. Many supervisors want most of them from the last five to ten years, with older ones only for theories.',
          'Never cite a paper you only saw inside another paper. Open it, or write “as cited in”.',
          'If an AI tool gives you a reference, search for the title before you use it. These tools can invent papers that look real.',
        ],
      },
      {
        id: 'mistakes', title: 'Common mistakes',
        points: [
          'Starting every paragraph with an author’s name.',
          'Three pages of definitions and half a page of studies. It should be the other way round.',
          'A theory that never appears again after Chapter Two. Bring it back when you discuss your results.',
          'Copying the literature review of an old project. The references give it away, because they all stop in the same year.',
          'Names in the text that are missing from the reference list, or the other way round.',
        ],
      },
    ],
  },
  {
    slug: 'chapter-four-results',
    name: 'How to write Chapter Four: results and discussion',
    published: '2026-12-25', updated: '2026-12-25',
    who: 'Anyone with a questionnaire, and anyone who has to choose a statistical test.',
    summary: 'The order to follow, how to read a frequency table, a mean score and a chi-square test, and how to write the discussion.',
    answer: 'Start with how many questionnaires came back, then describe who answered. Take your research questions one after the other: a table, then two or three sentences on what it shows. Test your hypotheses next. Finish with a discussion that compares each finding with the studies in Chapter Two. Report results that did not come out as you hoped.',
    note: 'Some departments want results and discussion in separate chapters, and some want software output in the appendix. Check before you format your tables.',
    next: 'Paste your survey answers into the FYPro editor and get the frequency table and the chart. It is free.',
    related: ['sample-size-yamane', 'chapter-three-methodology', 'chapter-five-conclusion'],
    parts: [
      {
        id: 'order', title: 'The order to follow',
        points: [
          'Response rate: how many you shared, how many came back and how many you could use.',
          'Who answered: age, sex, level or years in business, but only what matters to your study.',
          'Research questions: one heading for each, in the same order as Chapter One.',
          'Hypotheses: the test, the result and the decision.',
          'Discussion: what the findings mean, and how they compare with earlier studies.',
        ],
        example: {
          title: 'Reporting the response rate',
          lines: ['“A total of 297 questionnaires were shared. 271 were returned, and four were not usable because whole sections were empty. The analysis is based on 267 questionnaires, which is 89.9% of those shared.”', 'The numbers in this guide are from a made-up project about traders in Mushin market.'],
        },
      },
      {
        id: 'frequency', title: 'A frequency table, and what to write under it',
        text: 'How often the traders save:',
        table: [
          ['How often', 'Number of traders', 'Percentage'],
          ...SAVES.map(([label, n]) => [label, String(n), percent(n, PEOPLE)]),
          ['Total', String(PEOPLE), '100'],
        ],
        example: {
          title: 'Two ways to write about it',
          lines: [
            `Weak: “From the table, 64 respondents save daily, 126 respondents save weekly, 48 save monthly and 29 never save.” The reader can already see that.`,
            `Better: “Weekly saving was the most common habit (${percent(126, PEOPLE)}%). Together with those who save every day, ${percent(190, PEOPLE)}% of the traders save at least once a week, while about one in nine never saves.”`,
          ],
        },
        points: [
          'Give every table a number and a title, and mention it in the text before it appears.',
          'Percentages can add up to 100.1 or 99.9 because of rounding, as they do here. That is normal.',
          'Use a chart when the shape matters, and a table when the exact values matter. Do not show the same numbers in both.',
        ],
      },
      {
        id: 'mean', title: 'Mean scores from agree and disagree questions',
        text: '“Mobile money makes it easier for me to save.” Strongly agree counts as 5 and strongly disagree as 1.',
        table: [
          ['Answer', 'Score', 'Number of traders', 'Score × number'],
          ...AGREES.map(([label, score, n]) => [label, String(score), String(n), String(score * n)]),
        ],
        example: {
          title: 'Working out the mean',
          lines: [
            `Mean = ${AGREES.reduce((s, [, score, n]) => s + score * n, 0)} ÷ ${total(AGREES)} = ${meanScore(AGREES).toFixed(2)}.`,
            'The middle of a five-point scale is 3.0: (5 + 4 + 3 + 2 + 1) ÷ 5. Many departments call this the decision mean. A mean above it is taken as agreement.',
            `Write: “The traders agreed that mobile money makes saving easier (mean = ${meanScore(AGREES).toFixed(2)}).” Add the standard deviation, because it shows how much they differed.`,
          ],
        },
      },
      {
        id: 'test', title: 'Which test to use',
        table: [
          ['Your question', 'Your data', 'Test'],
          ['Are two groups or choices related?', 'Categories in both', 'Chi-square'],
          ['Do two groups have different averages?', 'Two groups and a number', 'Independent samples t-test'],
          ['Did the same people change?', 'A number, before and after', 'Paired samples t-test'],
          ['Do three or more groups differ?', 'Several groups and a number', 'One-way ANOVA'],
          ['Do two numbers move together?', 'Two numbers', 'Pearson correlation, or Spearman for ranks'],
          ['How much do several things explain one result?', 'Several predictors and one number', 'Regression'],
        ],
        points: ['The test should already be in Chapter Three. If you change it, change it there too, and say why.'],
      },
      {
        id: 'hypothesis', title: 'Reporting a hypothesis test',
        text: 'The null hypothesis: there is no relationship between using mobile money and saving regularly. Regularly means daily or weekly.',
        table: [
          ['Group', 'Saves regularly', 'Does not', 'Total'],
          ['Uses mobile money', `${CROSSED[0][0]}`, `${CROSSED[0][1]}`, '150'],
          ['Does not use it', `${CROSSED[1][0]}`, `${CROSSED[1][1]}`, '117'],
        ],
        example: {
          title: 'The result in words',
          lines: [
            `“A chi-square test showed a significant relationship between using mobile money and saving regularly, χ²(1, N = 267) = ${chiSquare(CROSSED).toFixed(2)}, p = 0.002. The null hypothesis was rejected. ${percent(118, 150)}% of the users saved regularly, compared with ${percent(72, 117)}% of the others.”`,
            'The rule is to reject the null hypothesis when p is below 0.05. Give the percentages too, because the p-value does not say how big the difference is.',
            'It shows a relationship, not a cause. People who already save may be the ones who choose mobile money.',
          ],
        },
        points: [
          'If the software prints p = 0.000, write p < 0.001. A probability is never exactly zero.',
          'If p is above 0.05, write “was not rejected”. Do not write that the null hypothesis was proved.',
        ],
      },
      {
        id: 'interviews', title: 'If you did interviews',
        points: [
          'Read all your notes twice, mark ideas that keep coming back, and group them into three to five themes.',
          'Use each theme as a heading. Say what people meant, then give one or two short quotes.',
          'Name people by a code, such as “Trader 4”, and never by their real names.',
          'Report the person who disagreed with everybody else. It makes the rest easier to believe.',
        ],
      },
      {
        id: 'discussion', title: 'Writing the discussion',
        text: 'For each main finding, write four things: what you found, which earlier study agrees or disagrees, the likely reason, and what it means for your theory.',
        points: [
          'Do not repeat the tables. Use the one number that matters.',
          'Compare with studies that are already in Chapter Two. If you need a new one, add it there as well.',
          'A result that surprised you is the best part of the discussion. Say why it may have happened.',
          'Do not claim more than you tested. Your traders are from one market, not from the whole of Nigeria.',
        ],
      },
      {
        id: 'check', title: 'Check it before you send it',
        points: [
          'Do the totals in every table match the number of usable questionnaires?',
          'Is every research question answered in one clear sentence?',
          'Is every test from Chapter Three here, and nothing extra?',
          'Do the numbers here match the abstract and Chapter Five?',
          'Can you explain each table aloud without reading it? The panel will ask.',
        ],
      },
    ],
  },
  {
    slug: 'chapter-five-conclusion',
    name: 'How to write Chapter Five: summary, conclusion and recommendations',
    title: 'How to write Chapter Five, with examples',
    published: '2026-12-25', updated: '2026-12-25',
    who: 'Every department, when Chapter Four is finished.',
    summary: 'What goes in each section, how the summary differs from the conclusion, and recommendations that come from your findings.',
    answer: 'Chapter Five has five usual parts: a summary of what you did and found, a conclusion that answers your aim, recommendations that each come from a finding, limitations, and suggestions for further study. Nothing in it should be new. If a fact, figure or author appears here for the first time, move it to an earlier chapter.',
    note: 'Some departments also ask for “contribution to knowledge”. If yours does, write two or three sentences on what people can now know or do because of your study.',
    next: 'The AI Supervisor in FYPro reads your chapter and marks what does not follow. Three checks are free.',
    related: ['chapter-four-results', 'how-to-write-an-abstract', 'defence-questions'],
    parts: [
      {
        id: 'sections', title: 'The sections and what each one answers',
        table: [
          ['Section', 'The question it answers', 'Usual length'],
          ['Summary of findings', 'What did you do, and what did you find?', 'One to two pages'],
          ['Conclusion', 'So what is the answer to your aim?', 'One or two paragraphs'],
          ['Recommendations', 'Who should do what because of it?', 'Three to five points'],
          ['Limitations', 'What should a reader be careful about?', 'One paragraph'],
          ['Suggestions for further study', 'What should the next student look at?', 'Two or three points'],
        ],
      },
      {
        id: 'summary', title: 'Summary and conclusion are not the same',
        text: 'The summary repeats what happened. The conclusion says what it means. These examples are from a made-up project.',
        example: {
          title: 'One finding, written both ways',
          lines: [
            'Summary: “The study surveyed 267 registered traders. Those who use mobile money were more likely to save every day or every week than those who do not.”',
            'Conclusion: “Mobile money appears to support the habit of saving among traders in Mushin market. The study cannot say that it causes the habit, because the traders chose for themselves whether to use it.”',
          ],
        },
        points: [
          'Write the summary in the order of your objectives, one short paragraph for each.',
          'Use the past tense for what you did, and the present tense for what you conclude.',
          'Read your aim again, then your conclusion. The second should answer the first without the pages between them.',
        ],
      },
      {
        id: 'recommendations', title: 'Recommendations that come from your findings',
        text: 'A recommendation needs three things: a finding behind it, a named person or body, and an action they could really take.',
        table: [
          ['Finding', 'Weak', 'Better'],
          ['Traders stop using mobile money after a failed transfer', 'Government should improve the economy.', 'Mobile money companies should show traders how to report a failed transfer, and say when it will be settled.'],
          ['Few traders know that a savings option exists', 'There should be more awareness.', 'The market association should ask agents to show the savings option at its monthly meeting.'],
        ],
        points: ['If you cannot name the finding, delete the recommendation. “Why do you recommend this?” is an easy question for a panel.'],
      },
      {
        id: 'limits', title: 'Limitations',
        points: [
          'Name real ones: one market, one period, answers people gave about themselves, a machine that was not available.',
          'Say how each one could change the result, and what you did to reduce it.',
          'Leave out “time and money” unless you say what they stopped you from doing.',
          'Two honest limitations are better than six general ones. Saying them first takes the question away from the panel.',
        ],
      },
      {
        id: 'further', title: 'Suggestions for further study',
        points: [
          'Turn a limitation into a study: “This work asked traders how much they save. A later one could compare the answers with their records.”',
          'Follow a surprise in your results.',
          'Make it specific enough for another student to start from. “More research should be done” helps nobody.',
        ],
      },
      {
        id: 'mistakes', title: 'Common mistakes',
        points: [
          'Pasting paragraphs from Chapter Four and calling them a summary.',
          'New citations or new figures.',
          'Conclusions about the whole country from a sample in one place.',
          'Recommendations you had in mind before you collected any data.',
          'Numbers that changed in Chapter Four after a correction, but not here.',
        ],
      },
    ],
  },
  {
    slug: 'how-to-write-an-abstract',
    name: 'How to write an abstract for your final year project',
    title: 'How to write a project abstract, with an example',
    published: '2026-12-25', updated: '2026-12-25',
    who: 'Every department. Write it last, even though it comes first.',
    summary: 'Five sentences to start from, a full example, and the mistakes that send an abstract back.',
    answer: 'An abstract is one paragraph, often 150 to 300 words, that covers the whole project: the problem, the aim, the method, the main results with their numbers, and the conclusion. Write it after Chapter Five. Leave out citations, tables and anything that is not in the project.',
    note: 'Word limits differ. Check your handbook, and check if yours wants keywords and single line spacing.',
    next: 'FYPro can draft an abstract from your own chapters, using your own figures. Three section drafts are free.',
    related: ['chapter-five-conclusion', 'chapter-four-results', 'defence-questions'],
    parts: [
      {
        id: 'five', title: 'Five sentences to start from',
        table: [
          ['Sentence', 'What it says', 'How it can begin'],
          ['1. Problem', 'What is wrong or not known', '“Traders in … handle cash every day, yet …”'],
          ['2. Aim', 'What you set out to do', '“This study examined …”'],
          ['3. Method', 'Design, sample, instrument and analysis', '“A descriptive survey of 267 …”'],
          ['4. Results', 'The main findings, with numbers', '“The results showed that …”'],
          ['5. Conclusion', 'What it means, and one recommendation', '“The study concludes that …”'],
        ],
        points: ['Write one sentence for each, then add detail to the method and the results until you reach the length you need.'],
      },
      {
        id: 'example', title: 'A full example',
        text: 'The project is made up, and the numbers match the ones in our Chapter Four guide.',
        example: {
          title: 'Effect of mobile money use on the savings habits of traders in Mushin market, Lagos',
          lines: [
            `“Traders in Mushin market handle cash every day, yet little is known about whether mobile money changes how they save. This study examined the relationship between mobile money use and savings habits among registered traders in the market. A descriptive survey design was used. From a population of 800 traders, a sample of 267 was obtained with the Yamane formula, and respondents were chosen from every section of the market. Data were collected with a questionnaire and analysed with frequencies, percentages and the chi-square test. The results showed that ${percent(190, PEOPLE)}% of the traders saved at least once a week. Those who used mobile money were more likely to do so (${percent(118, 150)}%) than those who did not (${percent(72, 117)}%), and the relationship was significant (p = 0.002). The study concludes that mobile money use is associated with more regular saving, although it does not show a cause. It recommends that the market association work with mobile money agents to show traders how to use the savings option.”`,
            'Keywords: mobile money, savings habits, market traders, Mushin, Lagos',
          ],
        },
      },
      {
        id: 'differences', title: 'For computing and laboratory projects',
        points: [
          'Computing: name the problem, what you built, the main tools, how you tested it and the result of the test. “The system was successfully implemented” is not a result.',
          'A trained model: give the size of the dataset and the measures, such as precision and recall, and not accuracy alone.',
          'Laboratory: give the ranges you tested and the best value with its unit and conditions.',
          'Engineering design: say which standard you designed to, and if the design met it.',
        ],
      },
      {
        id: 'mistakes', title: 'Mistakes that send it back',
        points: [
          'It has no numbers. Many people read only the abstract, so give them the result.',
          'It is written in the future tense, left over from the proposal.',
          'Half of it is background. One sentence is enough.',
          'It has citations, abbreviations nobody has explained, or “see Table 4.2”.',
          'Its numbers do not match Chapter Four. Check this last, after your final corrections.',
        ],
      },
      {
        id: 'check', title: 'Check it before you print',
        points: [
          'Give it to someone from another department. Can they say what you did and what you found?',
          'Count the words.',
          'Read it beside your objectives. Is the answer to each main one there?',
          'Learn it. It is the best answer to “tell us about your project”.',
        ],
      },
    ],
  },
  {
    slug: 'using-ai',
    name: 'Can you use AI for your final year project in Nigeria?',
    title: 'Can you use AI for your final year project?',
    published: '2026-12-25', updated: '2026-12-25',
    who: 'Every department, before you open ChatGPT, FYPro or any other AI tool.',
    summary: 'What one Nigerian university’s policy allows, how to say that you used AI, and which kind of tool suits which job.',
    answer: 'It depends on your university, so ask before you start. LAUTECH’s 2026 policy is one written example. It lets students use AI to plan, improve their own writing and find weak points. It does not let them present AI work as their own or invent data, and any project that used AI must say so after the abstract. You stay responsible for every line.',
    note: 'FYPro is an AI tool and we wrote this guide, so check what we say about tools for yourself. Your own department’s rule always comes first.',
    next: 'FYPro marks every AI draft until you say that you have checked it, and it only cites papers from a real search.',
    related: ['choosing-a-topic', 'chapter-two-literature-review', 'defence-questions'],
    sources: [
      { name: 'Ladoke Akintola University of Technology (2026). LAUTECH policy on artificial intelligence (AI), sections 9 and 10.', url: 'http://lautech.edu.ng/sites/default/files/2026-10/LAUTECH%20Artificial%20Intelligence%20Policy%20.pdf' },
      { name: 'Weber-Wulff, D., et al. (2023). Testing of detection tools for AI-generated text. International Journal for Educational Integrity, 19, Article 26.', url: 'https://doi.org/10.1007/s40979-023-00146-z' },
    ],
    parts: [
      {
        id: 'policy', title: 'What one Nigerian policy says',
        text: 'Ladoke Akintola University of Technology (LAUTECH) published an AI policy in 2026. We read it on 25 December 2026. These are its main points for projects, in our words.',
        table: [
          ['Allowed, unless a course rule says otherwise', 'Not allowed'],
          ['Correcting grammar and making your own text clearer', 'Presenting work that AI wrote, fully or partly, as your own original work'],
          ['Mapping the literature and organising ideas', 'Making up or changing research data'],
          ['Exploring other approaches to a topic', 'Naming an AI tool as an author'],
          ['Asking a tool to find gaps and weak points in your draft', 'Using it for an assessment without the lecturer’s permission'],
        ],
        points: [
          'The policy says every reference, figure and fact that came with help from AI must be checked against the original source.',
          'If AI was used without permission, or without saying so, it is handled as academic misconduct.',
          'A supervisor or examiner may ask you to explain how you used it, including in an oral examination.',
          'This is one university. Yours may be stricter, looser or still deciding.',
        ],
      },
      {
        id: 'ask', title: 'How to ask your supervisor',
        text: 'Ask early and be specific. “Can I use AI?” is easy to refuse. A clear list is easier to agree to.',
        example: {
          title: 'A message you can adapt',
          lines: [
            '“Good morning, sir. I would like to know the department’s rule on AI tools for our projects. I want to use one to check my grammar, to find weak points in my draft and to practise for the defence. I will write the chapters myself and check every source. Is this allowed, and should I state it in the project? Thank you, sir.”',
            'Keep the reply. If the answer is spoken, send a short message to confirm what you understood.',
          ],
        },
      },
      {
        id: 'disclose', title: 'How to say that you used it',
        text: 'LAUTECH asks for a section headed “Use of Artificial Intelligence” straight after the abstract. It should name the tool, the purpose, the stage of the work and how much the tool contributed. If your department has no format, those four points are a good start.',
        example: {
          title: 'Wording you can adapt',
          lines: [
            '“[Name of tool] was used to [purpose, such as check grammar or find weak arguments] while writing [chapters or stage]. It did not produce the data or the results. I checked all its suggestions and sources, and I take full responsibility for the content of this project.”',
            'Only write what is true. If a tool drafted a section for you, say that it did.',
          ],
        },
      },
      {
        id: 'tools', title: 'Which kind of tool suits which job',
        table: [
          ['Job', 'Kind of tool', 'What to watch'],
          ['Explaining an idea you do not understand', 'A general chatbot, such as ChatGPT, Gemini or Claude', 'It can be wrong and sound sure. Check with a textbook.'],
          ['Finding papers', 'Google Scholar or Semantic Scholar', 'Open the paper. A search result is not proof that it says what you need.'],
          ['Keeping references', 'Zotero or Mendeley', 'Check capital letters and missing details in the final list.'],
          ['Analysing survey data', 'SPSS, Excel, R or JASP', 'You must be able to explain the test you ran.'],
          ['Following one project from topic to defence', 'FYPro', 'Its drafts and comments are suggestions. Read, change and check them.'],
          ['Practising for the defence', 'Classmates, or FYPro’s practice defence', 'A practice score does not predict your real one.'],
        ],
      },
      {
        id: 'risks', title: 'What usually goes wrong',
        points: [
          'References that do not exist. A chatbot can invent an author, a title and a journal. Search for the exact title of everything you cite.',
          'Results nobody collected. Never ask a tool to fill in questionnaires or produce readings. That is making up data, whatever the policy says about AI.',
          'Text you cannot explain. The panel asks about the words on the page. If you would not say it that way, rewrite it.',
          'Private information. Do not paste in names, phone numbers or answers that can identify the people you surveyed.',
          'The same general paragraph as everybody else. Tools do not know your market, your clinic or your laboratory. You do.',
        ],
      },
      {
        id: 'detectors', title: 'What about AI detectors?',
        text: 'They make mistakes in both directions. A 2023 study tested 14 of them and concluded that they were neither accurate nor reliable. LAUTECH’s policy says that a detector’s score is not, on its own, evidence of misconduct. Your department may still use one.',
        points: [
          'Keep your notes, your older versions and the papers you read. They show how the work grew.',
          'Do not pay for a tool that promises to “humanise” text. It hides the problem from a machine, not from an examiner.',
          'The best protection is being able to explain every page.',
        ],
      },
    ],
  },
]
