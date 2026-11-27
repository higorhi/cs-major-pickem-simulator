/*
 * Event module: PGL Major Singapore 2026, Stage 2 (16-team Swiss).
 * Teams MUST be listed in initial seed order (seed 1 first). Round 1 pairs seed i vs seed i+8.
 * vrs / hltv are the points shown on each ranking; adjust is an optional manual tweak in Elo points.
 */
(self.MajorEvents = self.MajorEvents || []).push({
  id: "singapore-2026-stage2",
  name: "PGL Major Singapore 2026",
  stage: "Stage 2",
  ratingsAsOf: { vrs: "2026-11-27", hltv: "2026-11-23" },
  teams: [
    {"name":"FUT","logo":"https://img-cdn.hltv.org/teamlogo/Os71GAOy8KDuQFc0M8HE6O.png?ixlib=java-2.1.0&s=828ea5ad48c3f170daf3ab9d983c8048&w=100","vrs":1612,"hltv":224},
    {"name":"Nemiga","logo":"https://img-cdn.hltv.org/teamlogo/6ZPCm5r3XyGByXkFGiRnLh.png?ixlib=java-2.1.0&s=ec51c91e709bd6a892d27978e83115d5&w=100","vrs":1615,"hltv":284},
    {"name":"G2","logo":"https://img-cdn.hltv.org/teamlogo/zFLwAELOD15BjJSDMMNBWQ.png?ixlib=java-2.1.0&s=88aeba1564bc27de69fb2302e47e1a7c&w=100","vrs":1571,"hltv":218},
    {"name":"1win","logo":"https://img-cdn.hltv.org/teamlogo/zbmzI2IMFNwHUvTO4EHaTZ.png?ixlib=java-2.1.0&s=4386b1cf14aad08da4fa872894c4c44f&w=100","vrs":1510,"hltv":150},
    {"name":"NAVI","logo":"https://img-cdn.hltv.org/teamlogo/9iMirAi7ArBLNU8p3kqUTZ.svg?ixlib=java-2.1.0&s=4dd8635be16122656093ae9884675d0c","vrs":1764,"hltv":342},
    {"name":"Astralis","logo":"https://img-cdn.hltv.org/teamlogo/9bgXHp-oh1oaXr7F0mTGmd.svg?ixlib=java-2.1.0&s=f567161ab183001be33948b98c4b2067","vrs":1482,"hltv":86,"adjust":-30},
    {"name":"The MongolZ","logo":"https://img-cdn.hltv.org/teamlogo/bRk2sh_tSTO6fq1GLhgcal.png?ixlib=java-2.1.0&s=1bd99148a19e1e706b543500206901d4&w=100","vrs":1751,"hltv":277},
    {"name":"MIBR","logo":"https://img-cdn.hltv.org/teamlogo/m_JQ624LNFHWiUY-25uuaE.png?ixlib=java-2.1.0&s=bbcc329085294daa8e8a7111850b331b&w=100","vrs":1479,"hltv":122},
    {"name":"FlyQuest","logo":"https://img-cdn.hltv.org/teamlogo/fmqTgF6Ziw0uied7MO3_ri.png?ixlib=java-2.1.0&s=171deb954176f25d79fcec7dd528f4d1&w=100","vrs":1372,"hltv":15,"adjust":31},
    {"name":"NIP","logo":"https://img-cdn.hltv.org/teamlogo/-ttGATBV_P_HcZazxNNtIb.png?ixlib=java-2.1.0&s=8553ef1ff134f4171868cbfaf234836d&w=100","vrs":1511,"hltv":77,"adjust":24},
    {"name":"Liquid","logo":"https://img-cdn.hltv.org/teamlogo/JMeLLbWKCIEJrmfPaqOz4O.svg?ixlib=java-2.1.0&s=c02caf90234d3a3ebac074c84ba1ea62","vrs":1540,"hltv":115},
    {"name":"Eternal Fire","logo":"https://img-cdn.hltv.org/teamlogo/Tafdq71X3B_-73b73bAixr.png?ixlib=java-2.1.0&s=acf07fab5478f7dda7201085fc55e467&w=100","vrs":1470,"hltv":77},
    {"name":"PARIVISION","logo":"https://img-cdn.hltv.org/teamlogo/MFcDe-M8wfGOUU6x4sRELR.png?ixlib=java-2.1.0&s=dccd3a3351064dd1ab9afebbed8443a9&w=100","vrs":1587,"hltv":192},
    {"name":"Imperial","logo":"https://img-cdn.hltv.org/teamlogo/bBDk6-rND06sAzn67b5RdP.png?ixlib=java-2.1.0&s=c9a241092d2878cd5742a4322b65a691&w=100","vrs":1381,"hltv":21},
    {"name":"Lynn Vision","logo":"https://img-cdn.hltv.org/teamlogo/DPcHT21uWwK1hDD_3txlL9.png?ixlib=java-2.1.0&s=1529ee0026d4e588254fbcd85037eeff&w=100","vrs":1322,"hltv":26},
    {"name":"100 Thieves","logo":"https://img-cdn.hltv.org/teamlogo/8ypjXDe-cyvtUGWqzqhjce.png?ixlib=java-2.1.0&s=a6f3603442e3e1a51557b3e279b4e7bb&w=100","vrs":1508,"hltv":49}
  ],
  // Default Pick’Em cards: 2 teams to go 3–0, 6 to advance (3–1 / 3–2), 2 to go 0–3.
  cards: [
    {
      "name": "Card A",
      "threeZero": [
        "The MongolZ",
        "FUT"
      ],
      "advance": [
        "NAVI",
        "Nemiga",
        "G2",
        "PARIVISION",
        "1win",
        "Liquid"
      ],
      "zeroThree": [
        "Lynn Vision",
        "Imperial"
      ]
    },
    {
      "name": "Card B",
      "threeZero": [
        "The MongolZ",
        "NAVI"
      ],
      "advance": [
        "FUT",
        "Nemiga",
        "G2",
        "PARIVISION",
        "1win",
        "Liquid"
      ],
      "zeroThree": [
        "Lynn Vision",
        "Imperial"
      ]
    }
  ],
  sources: [
    {
      "label": "HLTV ranking, Nov 23 2026",
      "url": "https://www.hltv.org/ranking/teams/2026/november/23"
    },
    {
      "label": "VRS, Nov 27 2026",
      "url": "https://www.hltv.org/valve-ranking/teams/2026/november/27"
    },
    {
      "label": "Stage 2 opening matches",
      "url": "https://www.hltv.org/news/46076/pgl-major-singapore-stage-2-opening-matches-set"
    },
    {
      "label": "Valve Major supplemental rulebook",
      "url": "https://github.com/ValveSoftware/counter-strike_rules_and_regs/blob/main/major-supplemental-rulebook.md"
    }
  ]
});
