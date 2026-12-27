'use strict';

/* Season one of the story ride: "The Borrowed Hour". Every episode is thirty minutes.
   A scene is [name, seconds, power, options]. Power is % of FTP: a number, [from,to], or null for a
   choice your legs make. Options:
     era     where you are from here on           label   what the HUD calls it
     say     'seconds|who|words' (add |flag or |!flag to say it only if you did, or didn't, do something)
     bring   'dot' rides with you  ·  chase {who,win,lose}  ·  sight {kind,say,else}  ·  jump: time travel
     choice  {ask, hard, easy}  ·  fork {hard:[...],easy:[...]} same lengths, so an episode never changes length
   {name} is the rider. {w} is the power for this scene. Dates and places are real unless they talk. */
const storyCast={
  o:{name:'Otis',voice:'Puck',pitch:1.12,rate:1.12,style:'A witty, fussy, warm-hearted brass time machine with impeccable comic timing. Dry, quick, a little vain.'},
  d:{name:'Dot',voice:'Kore',pitch:1.28,rate:1.1,style:'A fearless young mail rider from 1884 Florida. Bright, teasing, breathless from pedaling, light Southern accent.'},
  q:{name:'Professor Quill',voice:'Kore',pitch:.86,rate:.98,style:'A brilliant elderly inventor. Crisp, amused, kind, slightly distracted.'},
  s:{name:'The Surveyor',voice:'Charon',pitch:.74,rate:.95,style:'A calm, tired, mysterious traveler speaking quietly. Knows more than he says.'},
  i:{name:'Ida Pettibone',voice:'Kore',pitch:.96,rate:1.02,style:'A tough, dry-humored orange grower in 1895. Deadpan, practical, slow Southern drawl.'},
  b:{name:'Buck Delancey',voice:'Sadachbia',pitch:1.02,rate:1.2,style:'A shameless fast-talking 1925 Florida land salesman. Huge grin, never stops selling.'},
  m:{name:'Mission radio',voice:'Orus',pitch:.8,rate:1.02,style:'A calm 1969 launch commentator on a crackling radio. Measured and precise.'}
};
const storyEras={
  now:{year:'Today',place:'Central Florida'},
  river:{year:'1884',place:'The St. Johns River'},
  freeze:{year:'1895',place:'The night of the Great Freeze'},
  boom:{year:'1925',place:'The Florida land boom'},
  ice:{year:'11,000 BC',place:'The last of the Ice Age'},
  apollo:{year:'July 16, 1969',place:'Launch day'},
  between:{year:'??:??',place:'Between hours'}
};
const storySeason={id:'s1',title:'The Borrowed Hour',episodes:[
{id:'e1',title:'The Wrong Turn',route:'featured-lake-monroe',tease:'A time machine has moved into your bike computer. He’d like a word.',type:'Tempo with three long efforts',gear:'The river gear',scenes:[
  ['wake',240,[45,64],{era:'now',label:'Warm up',say:[
    '4|o|Testing. Testing. Is this thing on? Oh good. You’re on. That’s the important half.',
    '18|o|Don’t look around. I’m in your bike computer. My name is Otis, and I’m a time machine.',
    '36|o|I had a brass cabinet once. Velvet seats. Now I share four inches of screen with your heart rate.',
    '58|o|Here’s how it works. You pedal, I exist. You stop, I don’t. So, no pressure.',
    '84|o|I was built by Professor Winifred Quill. Brilliant woman. Terrible at labeling switches. One day, at three o’clock, she vanished.',
    '112|o|I’d tell you what happened at four, but there’s a problem. Somebody has stolen the hour in between.',
    '140|o|Every day, all through history, two fifty-nine, blink, four o’clock. People think they dozed off.',
    '168|o|The Professor hid five gears from my clockwork in five different years. Find the gears, and we find her.',
    '200|o|And to jump through time I need a burst of power. Short, rude and enormous. How are those legs?']}],
  ['charge',70,80,{label:'Build the charge',sight:{kind:'surveyor',say:['0|o|Hm. A person in a white coat, with a tripod. Nobody’s surveying this road today. I checked.'],else:['0|o|Hold {w} watts. I’m warming up. It smells like toast. That’s normal.']},say:[
    '4|o|Building charge. Hold it right there, and try not to think about what happens if I miscounted.',
    '48|o|When I say go, everything you’ve got. Twenty-five seconds. Any loose change, put it away.']}],
  ['jump',25,130,{label:'Jump!',jump:'river',say:['1|o|Go! Pedal like you left the stove on!']}],
  ['landed',95,55,{era:'river',label:'Catch your breath',say:[
    '5|o|Ha! Eighteen eighty-four! Breathe in. Woodsmoke, horse, and not one brunch place.',
    '22|o|The road’s a little sandy. They’ll pave it in about forty years, if you’d like to wait.',
    '44|d|You there! What in creation are you riding? Both your wheels shrank!',
    '58|o|That’s Dot Merriweather. She carries the mail around Lake Monroe. She’s about to race you. She races everybody.',
    '78|d|First one to the big oak wins, and I should warn you, I’ve never met second place!'],bring:'dot'}],
  ['race',180,90,{label:'Race Dot',bring:'dot',chase:{who:'Dot',ahead:true,win:'You beat Dot to the oak',lose:'Dot takes the oak'},say:[
    '3|o|{w} watts. She’s on a wheel taller than she is, and she has forty pounds of mail. Do not lose this.',
    '46|d|Is that all? The Tuesday mail’s faster than you!',
    '96|o|I’m told the trick to these high wheels is not stopping. There’s no brakes to speak of. She seems fine with it.',
    '148|d|There’s the oak! Come on, come on!']}],
  ['talk',90,55,{label:'Ride with Dot',bring:'dot',say:[
    '4|d|Not bad, for somebody dressed as a lizard.',
    '18|d|If you’re hunting strange things, there’s a person in a white coat. Pounds stakes where there isn’t any road. Never says a word.',
    '42|d|And the landing clock’s been wrong ever since. Skips right over three. The captain’s missed lunch for a week.',
    '64|o|That’s our thief. Or our witness. Or a very lost ice cream man.']}],
  ['choose',45,null,{label:'Choose',bring:'dot',choice:{
    ask:'0|o|Decision time, and I let legs vote. Push hard to chase the Surveyor into the swamp. Ease off to help Dot get the mail to the boat.',
    hard:{title:'Chase the Surveyor',flag:'swamp',say:'d|The swamp road? You’re cracked! Good luck! Mind the logs that blink!'},
    easy:{title:'Help Dot with the mail',flag:'mail',say:'d|A gentleman! Or whatever you are. Come on, the boat won’t wait!'}}}],
  {fork:{hard:[
    ['a1',150,99,{label:'Into the swamp',say:[
      '3|o|{w} watts. The mosquitoes here are the size of a mortgage, so speed is a health decision.',
      '40|o|There! White coat, between the trees. How is anyone that fast carrying a tripod?',
      '88|o|That log blinked. Keep left. Keep very left.',
      '124|o|Hold on, hold on, we’re closing.']}],
    ['a2',60,55,{label:'Listen',say:['4|o|Lost them. Sit up a second. Listen.','20|o|Hammering. They’re putting in another stake. Get ready to go again.']}],
    ['a3',150,100,{label:'Close the gap',sight:{kind:'surveyor',say:['0|o|There! On the right! Look at the wrist! Look at the wrist!'],else:['0|o|I saw the wrist! Did you see the wrist?']},say:[
      '4|o|Go, go. {w} watts and quietly. You breathe like a steam engine, did you know that?',
      '62|o|A wristwatch. In eighteen eighty-four. That person is not from here.',
      '104|s|You’re early. You’re always early.',
      '118|o|What did he mean, always? {name}? What did he mean?']}],
    ['a4',60,55,{label:'What’s that?',say:['4|o|He’s gone. But he dropped something shiny, right in the middle of the road.','26|o|And I could be wrong, but nobody drops a thing that neatly. I think he left it for us.']}],
    ['a5',150,97,{label:'Out of the swamp',say:['4|o|Got it. Now, that log is following us. {w} watts, please.','52|o|It’s a brass gear. With my serial number. Oh, I have missed that gear.','100|o|Solid road ahead. The log has given up. It looks disappointed.']}]
  ],easy:[
    ['a1',150,86,{label:'Carry the mail',bring:'dot',say:[
      '3|d|Take this sack. If it moves, that’s Mrs. Hollis’s chicken. She mails it to her sister and her sister mails it back.',
      '44|o|{w} watts, with poultry. I have been to the fall of Rome and this is new.',
      '92|d|Baron deBary runs these steamers. If we’re late he makes a face. It’s a very expensive face.',
      '126|d|Whistle’s blowing! Keep on!']}],
    ['a2',60,55,{label:'Down to the water',bring:'dot',say:['4|d|Easy through the sand here. It eats wheels.','24|o|She’s right. It ate a wagon. I can see the wagon.']}],
    ['a3',150,88,{label:'Catch the steamboat',bring:'dot',sight:{kind:'steamboat',wait:105,say:['0|d|There she is! Out on the water! Wave, go on, wave!'],else:['0|d|Hear that whistle? She’s just behind the trees!']},say:[
      '4|d|Last mile! {w}, whatever a watt is!',
      '66|o|Paddle wheel, white rails, smoke like a factory. In a few years the railroad ends all this. Look while you can.',
      '112|d|Captain! Captain! We’ve got the mail! And a chicken!']}],
    ['a4',60,55,{label:'A parcel for you',bring:'dot',say:['4|d|Well, that’s peculiar. Captain says there’s a parcel. For whoever turns up on the wrong kind of bicycle.','30|o|Paid for last week. In cash. By somebody in a white coat.']}],
    ['a5',150,86,{label:'Back up the road',bring:'dot',say:['4|o|Open it while you ride. Carefully. {w} watts.','40|o|It’s a brass gear. With my serial number. Oh, I have missed that gear.','88|d|You helped me when you could’ve been chasing ghosts. I won’t forget it. I owe you one, Lizard.']}]
  ]}},
  ['gear',70,55,{label:'The first gear',say:[
    '4|o|One gear. Four to go. I can feel my left side again. I have a left side!',
    '26|o|Oh. Oh no. Look back. No, don’t look back. You know that missing hour? The hole it left is coming up the road.',
    '50|o|If it catches us, we never had this conversation. Get ready.']}],
  ['hole',150,104,{label:'Outrun the missing hour',chase:{who:'The hole in time',win:'You outran the missing hour',lose:'The missing hour got a bite'},storm:.7,say:[
    '2|o|Ride! {w} watts! It’s eating the road!',
    '38|o|The birds just stopped. Not stopped singing. Stopped.',
    '78|o|Halfway! Don’t slow down! I just forgot the word for spoon!',
    '122|o|Nearly charged! Hold it, hold it, then jump on my word!']}],
  ['home',25,130,{label:'Jump!',jump:'now',say:['1|o|Now! Now now now!']}],
  ['cool',240,[60,42],{era:'now',label:'Cool down',say:[
    '6|o|Today. Pavement. Car horns. I could kiss that mailbox.',
    '28|o|You did well. I’d shake your hand, but, you know. No hand.',
    '54|o|I keep thinking about him. You’re always early. That’s not a thing you say to a stranger.|swamp',
    '54|o|That Dot. I looked her up, you know. She carried the mail for thirty-one years. Never once late.|mail',
    '84|o|Wait. There’s paper wrapped around the gear. It’s the Professor’s handwriting.',
    '102|o|It says: do not trust the one who knows the way home.',
    '122|o|Well. I know the way home.',
    '138|o|That’s awkward.',
    '156|o|Same time tomorrow?']}]
]},
{id:'e2',title:'Fires Before Morning',route:'featured-clermont-hills',tease:'February 1895. By dawn every orange tree in Florida will be dead. You have until dawn.',type:'One-minute hard efforts',gear:'The orange gear',scenes:[
  ['warm',270,[45,66],{era:'now',label:'Warm up',say:[
    '4|o|You came back. I had a speech ready in case you didn’t. It was very moving.',
    '20|o|Last time, a man in a white coat told us we’re always early.|swamp',
    '20|o|Last time, a chicken, a steamboat, and a parcel from a man in a white coat.|mail',
    '40|o|And a note saying don’t trust the one who knows the way home. Which I’ve decided not to take personally.',
    '66|o|Look at these hills. This whole ridge used to be orange groves. As far as you could see, all the way down.',
    '92|o|Then came one winter. A freeze in December that took the fruit. And a warm January, so the trees woke up.',
    '120|o|New leaves. Sap running. And in February, it froze again, harder. The trees split open. People said it sounded like gunshots.',
    '150|o|The second gear is in the middle of that night. I’m sorry. I don’t pick them.',
    '180|o|You’ll be cold for about nine seconds. After that you’ll be too busy.']}],
  ['charge',45,82,{label:'Build the charge',say:['3|o|{w} watts. Charging. I’ve packed you a scarf. It’s imaginary.','30|o|On my word.']}],
  ['jump',25,130,{label:'Jump!',jump:'freeze',say:['1|o|Go! Go go go!']}],
  ['cold',80,55,{era:'freeze',label:'Get your bearings',say:[
    '4|o|February seventh, eighteen ninety-five. Twenty-something degrees and dropping. Listen to how quiet it is.',
    '24|i|You with the glass eyes. You here to stare, or can you carry fire?',
    '38|i|Ida Pettibone. Forty acres. I’ve got wood piles between the rows and nobody to light them. Everyone else went home to pray.',
    '60|o|She wants you to ride a torch down every row. A minute hard, then a minute to breathe. Say yes. Look at her.']}],
  ['f1',60,112,{label:'Light the first row',fire:true,say:['2|o|Torch in hand! {w} watts!','34|i|Low and steady! Light it, don’t burn it!']}],
  ['r1',60,52,{label:'Breathe',say:['6|i|That’s one. Smoke holds the warm down. That’s the idea, anyway.','34|o|Does it work?','40|i|Ask me in the morning.']}],
  ['f2',60,113,{label:'Second row',fire:true,say:['2|o|Again! {w}!','36|o|My screen’s fogging. I’m not crying. Time machines don’t.']}],
  ['r2',60,52,{label:'Breathe',say:['6|i|Husband planted these. Took eleven years to bear. He never tasted one. Said they were for later.','40|o|I like her. I’d like it noted that I like her.']}],
  ['f3',60,114,{label:'Third row',fire:true,sight:{kind:'surveyor',say:['0|o|There’s another torch! Someone else is lighting rows! White coat!'],else:['0|o|Somebody’s lit the row ahead of us. That wasn’t Ida.']},say:['2|o|{w}! Hot hands, cold feet!']}],
  ['r3',60,52,{label:'Breathe',say:['4|i|That one? Turned up at dusk. Hasn’t said a word. Works like three men.','26|o|He’s helping. Why would a thief help?','44|o|I don’t like it when villains are nice. It makes the paperwork harder.']}],
  ['choose',45,null,{label:'Choose',choice:{
    ask:'0|i|Wind’s turned. I can’t save it all. Go hard, and we fight for the north grove. Ease off, and help me save the seedlings and the mule.',
    hard:{title:'Fight for the north grove',flag:'grove',say:'i|Then ride, you beautiful fool. Ride!'},
    easy:{title:'Save the seedlings and the mule',flag:'mule',say:'i|Sensible. Mule’s called Senator. He doesn’t do anything either.'}}}],
  {fork:{hard:[
    ['b1',60,117,{label:'North grove, row one',fire:true,say:['2|o|{w} watts. All of it. Everything!','36|i|That’s it! That’s it!']}],
    ['b2',60,52,{label:'Breathe',say:['8|o|You can hear them. The trees. That cracking. Keep breathing.']}],
    ['b3',60,117,{label:'Row two',fire:true,say:['2|o|Again! For the later oranges!','38|o|Every row you light, that thermometer stops. For a minute. Then it goes again.']}],
    ['b4',60,52,{label:'Breathe',say:['6|i|Look at it, though. Look at that. Whole hill lit up like Christmas.','36|o|It’s the most beautiful losing I’ve ever seen.']}],
    ['b5',60,118,{label:'The last row',fire:true,say:['2|o|Last one! {w}! Make it count!','40|i|Leave it! Leave it, child. You did it. That’s all there is.']}],
    ['b6',90,52,{label:'Dawn',say:['6|i|Well. They’re gone. Most of them. But you see that one by the pump? Still green.','32|i|One tree. You can bud a whole grove off one tree. It just takes longer than I’ve got.','58|o|She’s wrong about that, by the way. She’s got thirty more years.']}]
  ],easy:[
    ['b1',60,100,{label:'Haul the seedlings',say:['2|o|{w} watts, and there are two hundred baby trees in this cart. Gently quickly.','36|i|Barn’s at the top. It’s always at the top.']}],
    ['b2',60,52,{label:'Coax the mule',say:['4|o|The mule has sat down.','16|i|Senator! Up!','28|o|The mule has considered the motion and tabled it.']}],
    ['b3',60,102,{label:'Second load',say:['2|o|Again! {w}! The mule is watching us work. He seems pleased.','38|i|Straw on top, thick! That’s it!']}],
    ['b4',60,52,{label:'Breathe',say:['6|i|Out there’s forty acres of my life. In here’s two hundred twigs. Funny which one matters.','38|o|Not funny at all, actually.']}],
    ['b5',60,103,{label:'Last load',say:['2|o|Last cart! {w}! And the mule is up! The mule is running! He’s passing us!','40|i|Senator! You old fraud!']}],
    ['b6',90,52,{label:'Dawn',say:['6|i|Grove’s gone. Knew it would be. But the twigs are green. Every one.','32|i|Ten years and there’ll be oranges on this hill again. I’ll be seventy. I’ll be insufferable.','58|o|I checked. She was.']}]
  ]}},
  ['gear',95,55,{label:'The second gear',say:[
    '4|i|Your quiet friend left this on the pump. Said it was yours. First thing he said all night.',
    '24|o|Gear number two! And it’s warm. He kept it in the fire so we’d not lose it in the frost.',
    '46|o|I can feel my mainspring. It’s, hm. It’s looser than I remember. That’s probably nothing.']}],
  ['push',180,96,{label:'Charge for home',storm:.35,say:[
    '3|o|Hole in time’s at the bottom of the hill, so let’s charge up. {w} watts.',
    '46|o|Here’s what bothers me. He knew we were coming. Twice. He had the gear ready. Twice.',
    '92|o|Either he can see the future, or we’re his past.',
    '132|o|Get ready to jump. Say goodbye to Ida.']}],
  ['home',25,130,{label:'Jump!',jump:'now',say:['1|i|Go on, get! And eat something!']}],
  ['cool',285,[58,42],{era:'now',label:'Cool down',say:[
    '6|o|Warm. Oh, that’s lovely. Warm.',
    '30|o|I looked it up. One old tree still stands behind a farmhouse near here. Nobody knows how it lived through the freeze.|grove',
    '30|o|I looked it up. There was a nursery near here in nineteen-oh-five. Pettibone and Senator. She named it after the mule.|mule',
    '62|o|Most of Florida’s growers left that spring. The ones who stayed budded new trees from whatever was still green.',
    '96|o|There’s paper on this gear too. The Professor again.',
    '114|o|It says: he is not stealing the hours. He is saving them up.',
    '134|o|Saving them up. For what? What do you do with a borrowed hour?',
    '164|o|I’m sure it’s nothing to do with my mainspring.',
    '196|o|Next time, somewhere sunny. Nineteen twenty-five. I’m told we can get a very good deal on a swamp.']}]
]},
{id:'e3',title:'Slightly Damp',route:'featured-cocoa-beach',tease:'1925. Everyone’s getting rich selling Florida. Some of it is even above water.',type:'Over-unders',gear:'The lucky gear',scenes:[
  ['warm',220,[45,66],{era:'now',label:'Warm up',say:[
    '4|o|Beach day! I can’t feel sand, but I resent it on principle.',
    '24|o|Recap. Two gears. One man in a white coat, who is saving up hours. And a Professor who still hasn’t called.',
    '52|o|This beach was empty a hundred years ago. Then somebody drew streets on a map and Florida lost its mind.',
    '80|o|People bought lots by mail. By telegram. In line at the bank. Same lot, sold ten times in a day.',
    '110|o|Many of those lots were, technically, ocean.',
    '134|o|Today you’ll go over your limit, then just under, then over. It’s called over-unders. It’s also called nineteen twenty-five.',
    '172|o|Keep a hand on your wallet.']}],
  ['charge',50,82,{label:'Build the charge',say:['3|o|{w} watts. The mainspring’s slipping a little, so give me a proper shove this time.','34|o|On my word.']}],
  ['jump',25,130,{label:'Jump!',jump:'boom',say:['1|o|Go! Buy low!']}],
  ['buck',90,55,{era:'boom',label:'Meet Buck',say:[
    '4|b|Friend! Friend! You look like a person who owns no beachfront whatsoever!',
    '18|b|Buck Delancey, Delancey Dream Estates! I’ve got a corner lot, sea breeze, sea view, sea!',
    '38|o|He’s standing in it. He is standing in the lot. It’s up to his knees.',
    '56|b|Slightly damp! Seasonal! Now what’ll you give me for it?',
    '72|o|Ask him about a gear.']}],
  ['o1',120,104,{label:'Over',say:['3|b|A brass gear? Sure! Won it at cards! It’s at the Blue Pelican! Follow me, I’ve got a motor car and no license!','30|o|{w} watts! He drives like he sells!','84|o|He’s just sold a lot to a man in the other lane.']}],
  ['u1',90,90,{label:'Under',say:['4|o|Settle just under. {w}. Breathe while pretending not to.','40|b|You’ve got good legs! Ever considered being a rickshaw? Ground floor opportunity!']}],
  ['o2',120,105,{label:'Over',say:['3|o|Over again. {w}.','36|o|Those are Tin Can Tourists. They drive down, sleep in their cars and live on canned beans. Happiest people in the state.','88|b|Beans! They could’ve had an estate!']}],
  ['u2',90,90,{label:'Under',say:['4|o|{w}. Nearly at the Pelican. It’s a soda fountain. With a very serious man on the door.','44|o|It’s Prohibition. That is not soda.']}],
  ['rest',80,55,{label:'The Blue Pelican',say:[
    '4|b|Here she is! My lucky gear! Never lost a hand with it. Until last night. Lady with spectacles cleaned me out.',
    '26|o|Spectacles? White hair? Mumbled about switches?',
    '38|b|That’s her! Left me the gear, took my pants! Said somebody’d be along.',
    '56|o|The Professor was here. Last night! {name}, she’s alive, and she’s cheating at cards!']}],
  ['choose',45,null,{label:'Choose',choice:{
    ask:'0|o|Whistles! It’s a raid! Push hard and we outrun the law. Ease off and we hide with the Tin Can Tourists. Legs, please!',
    hard:{title:'Outrun the law',flag:'ran',say:'b|Every man for himself! And I’m mostly myself!'},
    easy:{title:'Hide with the Tin Canners',flag:'hid',say:'o|Act natural. Hold this can of beans.'}}}],
  {fork:{hard:[
    ['c1',150,106,{label:'Outrun the law',chase:{who:'The law',car:true,win:'You outran a Model T',lose:'The law got a hand on your saddle'},say:['2|o|{w}! There’s a Model T behind us, and it can do forty-five! Downhill! With encouragement!','44|o|He’s shouting that you’re under arrest. Technically you won’t be born for decades. Keep going!','96|b|Tell them I went the other way! I’m in the other way!']}],
    ['c2',70,55,{label:'Behind the billboard',say:['4|o|Behind that billboard. Quietly. It says City of Tomorrow. There’s nothing behind it but us.','34|o|They’ve gone past. My heart. If I had one it’d be going like yours. Let me see. Goodness.']}],
    ['c3',150,107,{label:'Go again',chase:{who:'The law',car:true,win:'You lost them for good',lose:'They got your number plate. You don’t have one.'},say:['2|o|They’ve turned around! {w}! Go!','52|o|His radiator’s boiling! I can hear it! Ten more of those!','112|o|Steam everywhere! He’s stopped! He’s kicking it! Ha!']}],
    ['c4',70,55,{label:'Got away',say:['4|o|I have never been a fugitive before. I’d like a hat.','32|o|Look at the gear. Someone’s scratched a word inside. Hurry.']}]
  ],easy:[
    ['c1',150,88,{label:'Blend in',say:['2|o|{w} watts, but casually. We’re on holiday. We love beans.','42|o|That lady’s offered you a folding chair and her life story. She’s driven from Ohio. It took nine days.','96|o|The law’s walking right past. He’s been given a plate of beans. He can’t get away either.']}],
    ['c2',70,55,{label:'Beans',say:['4|o|This is the nicest hiding I’ve ever done.','30|o|They’ve soldered a tin can on every radiator, so they’ll know each other on the road. Isn’t that something?']}],
    ['c3',150,90,{label:'Ride out with the convoy',say:['2|o|The whole camp’s leaving. Forty cars, and us in the middle. {w} watts.','52|o|They’re singing. They’re all singing different songs. It’s dreadful. I love it.','108|o|The law just waved us through. He’s got a tin can on his hat.']}],
    ['c4',70,55,{label:'Clear',say:['4|o|A man in a white coat was in the last car. He tipped his hat. He was eating beans.','34|o|Look at the gear. Someone’s scratched a word inside. Hurry.']}]
  ]}},
  ['o3',110,103,{label:'Over',storm:.4,say:['3|o|Hole’s coming up the beach. Charge while you’re at it. {w}!','40|o|The word is Hurry. That’s it. Just Hurry. She’s never told me to hurry in my life.','82|o|I’ve lost another eleven seconds today. I’ve been keeping count. I didn’t want to say.']}],
  ['u3',75,88,{label:'Under',storm:.5,say:['3|o|{w}. It’s my mainspring, {name}. It’s running down. I think it’s been running down for a hundred and forty years.','40|b|Leaving so soon? Take a brochure!']}],
  ['home',25,130,{label:'Jump!',jump:'now',say:['1|o|Jump! Before he sells us something!']}],
  ['cool',220,[58,42],{era:'now',label:'Cool down',say:[
    '6|o|Home. And you now own a lot. He slipped the deed in your pocket.',
    '28|o|I’ve looked it up. It’s four hundred yards offshore. It’s worth nothing. It has a lovely view.',
    '56|o|The boom burst the next year. Then a hurricane. But some of those silly streets are the ones you’re riding on.',
    '88|o|Buck went back to Ohio and sold vacuum cleaners. He was very good at it. They mostly worked.',
    '118|o|About my spring. I don’t want you to worry. I’m only telling you because you’re the one holding me.',
    '148|o|Three gears. Two to go. And the next one is a bit further back than usual.',
    '172|o|How do you feel about elephants? Bigger. Hairier. How do you feel about cats?']}]
]},
{id:'e4',title:'Cold Feet',route:'featured-cross-seminole',tease:'Thirteen thousand years ago, Florida had mammoths. It also had something that ate mammoths.',type:'Long threshold efforts',gear:'The old gear',scenes:[
  ['warm',230,[45,66],{era:'now',label:'Warm up',say:[
    '4|o|Good news, I found you a helmet rated for wolves. Bad news, I made that up.',
    '24|o|Thirteen thousand years. That’s a long throw for an old spring. So today I need you steady, and I need you long.',
    '54|o|The sea was a couple of hundred feet lower. Florida was twice as wide. Grass everywhere, like Africa with worse sunsets.',
    '84|o|Mammoths. Ground sloths as tall as a house. Armadillos the size of a small car. All here. All real.',
    '114|o|They’ve pulled their bones out of the rivers near your house.',
    '136|o|And yes. Cats. With the teeth.',
    '158|o|The rule for cats is simple. You don’t have to be faster than the cat.',
    '174|o|Oh. No, it’s just the two of us. You do have to be faster than the cat.']}],
  ['charge',60,84,{label:'Build the charge',say:['3|o|{w} watts. A big one. I’m going to make a noise. Ignore the noise.','42|o|Thirteen thousand years. On my word.']}],
  ['jump',30,130,{label:'Jump!',jump:'ice',say:['1|o|Go! All of it! Don’t stop halfway, halfway is the Romans!']}],
  ['look',90,58,{era:'ice',label:'Take it in',say:[
    '6|o|Oh my.',
    '14|o|Nobody’s ever seen this from a bicycle. I’d bet quite a lot on that.',
    '36|o|Quietly now. There. The big shapes on the left are eating a tree. Not from a tree. The tree.',
    '66|o|The gear’s with the herd. They’re moving, so we’re moving. Ready?'],sight:{kind:'herd'}}],
  ['t1',300,96,{label:'Follow the herd',say:[
    '4|o|{w} watts, and we hold it for five minutes. They walk like it’s nothing. It’s not nothing.',
    '50|o|That little one keeps looking at you. I think it’s never seen knees like that.',
    '100|o|By the path, a glyptodont. It’s a tank that eats salad. Give it room.',
    '152|o|How’s the breathing? Slow it down. In through the nose. Smells like wet carpet. That’s authentic.',
    '204|o|There’s a stake by the path. A surveyor’s stake. Thirteen thousand years ago! Who is he measuring it for?',
    '258|o|Last forty seconds. Hold it smooth. I’m proud of you. Don’t make it weird.'],sight:{kind:'herd'}}],
  ['r1',100,52,{label:'At the water hole',say:[
    '5|o|Rest. Sip something. Not that. Not from there.',
    '26|o|I read the stake as we passed. It says: water here, thirty seconds, then go. That isn’t a survey. It’s directions.',
    '56|o|It’s directions for us.',
    '76|o|{name}? The birds have stopped. Real stopped. Don’t move quickly. Well. Do.']}],
  ['choose',45,null,{label:'Choose',choice:{
    ask:'0|o|Cat. Big cat. Forty yards. Push hard and we run for it. Ease off and we tuck in among the mammoths and hope they like us.',
    hard:{title:'Run for it',flag:'cat',say:'o|Running! We’re running! Good! Great! Oh, it’s running too!'},
    easy:{title:'Hide in the herd',flag:'herd',say:'o|Slowly. Between the legs. The big legs. Say nothing about ivory.'}}}],
  {fork:{hard:[
    ['g1',180,108,{label:'Outrun the sabertooth',chase:{who:'The sabertooth',cat:true,win:'You outran a sabertooth',lose:'The sabertooth got your bar tape'},say:['2|o|{w}! They’re ambushers! They tire! Please let them tire!','40|o|Don’t look left! I said don’t!','86|o|It’s got seven-inch teeth and it’s using all of them to smile!','136|o|It’s slowing! Keep going! It’s slowing!']}],
    ['g2',90,52,{label:'Safe?',say:['4|o|It’s sitting down. It’s licking a paw as if it never wanted us anyway. Typical.','36|o|That’s the closest I’ve ever come to being lunch, and I’m a clock.']}],
    ['g3',180,99,{label:'To the ridge',say:['3|o|Up to the ridge. {w} watts. I can see something shining up there.','60|o|I’ve worked it out, I think. The stakes. The gears. He’s not ahead of us.','110|o|He’s been here before. With us. As us. I don’t know. I need more gears to think.','150|o|There! On the rock! Go!']}]
  ],easy:[
    ['g1',180,90,{label:'In the herd',say:['3|o|{w} watts, and match their feet. You’re a mammoth now. A thin one.','44|o|The cat’s going round us. Looking for a way in. The old female’s watching it. She’s not worried, so I’m not worried.','98|o|I’m quite worried.','138|o|She’s just put her trunk on your shoulder. {name}. That’s, I don’t have a joke for that.'],sight:{kind:'herd'}}],
    ['g2',90,52,{label:'It’s gone',say:['4|o|The cat’s given up. It’s licking a paw as if it never wanted us anyway. Typical.','38|o|Three tons each, and they made room for us. People should hear about this.']}],
    ['g3',180,94,{label:'To the ridge',say:['3|o|Up to the ridge with them. {w} watts. Something’s shining up there.','60|o|I’ve worked it out, I think. The stakes. The gears. He’s not ahead of us.','110|o|He’s been here before. With us. As us. I don’t know. I need more gears to think.','150|o|There! On the rock! Go!'],sight:{kind:'herd'}}]
  ]}},
  ['gear',75,55,{label:'The fourth gear',say:[
    '4|o|Four. That’s four gears. And there’s one last stake here. Read it to me.',
    '24|o|No. Wait. Don’t read it. Look at it.',
    '38|o|{name}, that’s your handwriting.']}],
  ['push',175,96,{label:'Charge for home',storm:.45,say:[
    '4|o|Pedal while I panic. {w} watts.',
    '34|o|White coat. Fast on a bike. Always knows where we’ll be. Always early, he said. Because he remembers it.',
    '82|o|You’re the Surveyor. Or you will be. You’re stealing the hours. You. The one I’m strapped to.',
    '134|o|I’m not angry. I’m a little angry. Get us home.']}],
  ['home',30,130,{label:'Jump!',jump:'now',say:['1|o|Jump! And we’re going to talk about this!']}],
  ['cool',215,[58,42],{era:'now',label:'Cool down',say:[
    '6|o|So.',
    '16|o|I’ve been thinking, and I’ve decided that whatever you’re going to do, you must have had a reason.',
    '44|o|You outran a sabertooth for me. A thief wouldn’t do that. A thief would’ve thrown me at it.|cat',
    '44|o|You trusted a mammoth. A thief wouldn’t do that. Thieves don’t make friends that big.|herd',
    '76|o|They were gone within a thousand years or so. The mammoths, the cats, all of it. The grass grew over. Then came the oaks.',
    '110|o|I lost four minutes today, {name}. I just wasn’t there for a bit. Did you notice?',
    '138|o|One gear left. Titusville. July sixteenth, nineteen sixty-nine.',
    '160|o|And there’s a note on this one. It says: bring a lawn chair. Love, W.',
    '184|o|She’s waiting for us.']}]
]},
{id:'e5',title:'Ignition',route:'featured-space-coast',tease:'July 16, 1969. A million people on the roads, one rocket, and an old friend with a lawn chair.',type:'A long build to a big finish',gear:'The last gear',scenes:[
  ['warm',210,[45,66],{era:'now',label:'Warm up',say:[
    '4|o|Titusville. If you look across the water you can see the pads. They’re still at it. Isn’t that wonderful?',
    '28|o|Today we meet the Professor. I’ve been practicing being furious. I keep getting as far as hello.',
    '58|o|Apollo Eleven leaves at nine thirty-two in the morning. There were about a million people on these roads to see it go.',
    '88|o|So nobody’s driving anywhere. A bicycle, though. A bicycle’s the fastest thing in the county.',
    '118|o|Well. Second fastest.',
    '136|o|We’ll build all the way to launch. Each piece a bit harder. Like a countdown, but sweatier.',
    '172|o|Ready? My spring’s in no shape for a second try.']}],
  ['charge',50,82,{label:'Build the charge',say:['3|o|{w} watts. Come on, old spring.','36|o|On my word.']}],
  ['jump',25,130,{label:'Jump!',jump:'apollo',say:['1|o|Go! For all mankind! Go!']}],
  ['crowd',90,56,{era:'apollo',label:'Launch morning',say:[
    '5|o|Oh, look at them all. Tents. Station wagons. A man grilling at breakfast.',
    '24|m|This is Apollo Saturn launch control. We’re at T minus twenty minutes, and counting.',
    '44|o|Twenty minutes. She’ll be up the road by the water. She always liked to be close to the loud part.',
    '68|o|Let’s start the build.']}],
  ['s1',180,78,{label:'Stage one',say:['4|o|{w} watts. That’s nothing. That’s a warm engine.','44|o|Everyone’s got a radio on. All the same station. It’s like riding through one long sentence.','100|o|There’s a kid on that car roof with a cardboard helmet. He’s waving. Wave back.','146|m|All systems are go at this time.']}],
  ['s2',180,86,{label:'Stage two',say:['3|o|Up a notch. {w}.','40|o|I’ve got to tell you something, in case today goes badly. I was only ever supposed to run for a year.','92|o|She built me from a carriage clock and a sewing machine. She said, you’ll last till I find something better.','140|o|She never looked for anything better. I found that out later.']}],
  ['s3',180,94,{label:'Stage three',say:['3|o|{w}. This is where it gets honest.','42|m|T minus nine minutes, and counting.','74|o|Crowd’s all looking one way. Nobody’s looking at us. We could be on fire.','128|o|There! Up ahead! Lawn chair! White hair! That’s her!']}],
  ['prof',110,55,{label:'The Professor',say:[
    '4|q|You’re late. I’ve eaten both sandwiches.',
    '16|o|Professor! I, you, eighty-five years! I’m furious! Hello!',
    '32|q|Hello, Otis. You’re running down, my dear. I couldn’t fix it. There aren’t enough hours in the day.',
    '52|q|So a friend of ours offered to borrow some. One from every day there ever was. To keep you wound.',
    '76|q|That friend was you, {name}. Or will be. You were very sure about it.']}],
  ['choose',45,null,{label:'Choose',choice:{
    ask:'0|q|He’s gone quiet. He does that now. Push hard, and we tell him everything. Ease off, and we let him enjoy the rocket first.',
    hard:{title:'Tell Otis everything',flag:'told',say:'q|Yes. He’d want to know. Come on, then. Ride with me, and we’ll say it together.'},
    easy:{title:'Let him watch the rocket',flag:'secret',say:'q|Kind. Not simple, but kind. Let him have his rocket.'}}}],
  {fork:{hard:[
    ['h1',150,101,{label:'Tell him',say:['4|o|I’m back. What did I miss? Why’s everyone got that face?','18|q|The missing hour is in you, Otis. It’s all that’s keeping you ticking.','42|o|All those people. All those afternoons. For me?','70|o|Four o’clock naps. First kisses. Somebody’s whole last hour with their gran. For a clock?','112|o|{w} watts. Keep riding. I need a minute. Ha. A minute.']}],
    ['h2',60,56,{label:'A quiet minute',say:['6|o|I’m not worth an hour of anyone’s day. Let alone all of them.','24|q|That’s for the rider to decide, I think. It usually is.']}]
  ],easy:[
    ['h1',150,92,{label:'Get him closer',say:['4|o|I’m back. What did I miss?','14|q|Nothing, my dear. We were saying you’d want a better view.','32|o|Would I! {w} watts! To the water!','74|o|You’re both being very nice to me. It’s suspicious.','112|q|He’ll work it out. He always does. But not before the rocket.']}],
    ['h2',60,56,{label:'By the water',say:['6|o|What a spot. Look at it. White as a candle.','30|o|Thank you. For bringing me. I don’t think I’ve said.']}]
  ]}},
  ['count',90,97,{label:'The countdown',say:['2|m|T minus sixty seconds, and counting.','16|o|{w} watts! We go when it goes!','44|m|Twelve. Eleven. Ten. Nine. Ignition sequence starts.','56|m|Six. Five. Four. Three. Two. One. Zero. All engines running.','68|m|Liftoff! We have a liftoff!'],sight:{kind:'saturn',delay:57}}],
  ['fly',75,112,{label:'Liftoff!',say:['2|o|Go with it! Go! {w}!','24|o|You can feel it! I’m a bike computer, and I can feel it in my screws!','52|q|Nobody’s breathing. Look at them. A million people, and nobody’s breathing.'],film:'Apollo 11 lifts off',filmAt:2}],
  ['last',90,55,{label:'The last gear',say:[
    '6|o|Off they go. Three people and a flag. And they came back, you know. That’s my favorite part.',
    '32|q|Here. The fifth gear. I’ve been keeping my coffee on it.',
    '52|q|One last thing, Otis. Every hour that’s borrowed has to go back. The road’s coming apart without them.',
    '74|o|I know. I could hear it. I’ve been able to hear it for ages.']}],
  ['home',25,130,{label:'Jump!',jump:'now',storm:.5,say:['1|q|Go on. I’ll see you at the end. It’s sooner than you think.']}],
  ['cool',240,[58,42],{era:'now',label:'Cool down',say:[
    '6|o|Quiet here, isn’t it. After that.',
    '26|o|You told me the truth when it would’ve been easier not to. I’ll remember that. For as long as I do that sort of thing.|told',
    '26|o|I knew, you know. By the water. I just wanted to see the rocket. Thank you for letting me.|secret',
    '60|o|All five gears. And do you know what they are, when you put them together?',
    '80|o|They’re a winding key.',
    '98|o|So here’s where we are. If we give back the hours, history’s mended, and I stop. If we don’t, I tick along, and everything else unravels.',
    '134|o|I’m not going to tell you what to do. That’s new for me.',
    '160|o|But tomorrow we take them back. Every one. Through every year we’ve been.',
    '190|o|Bring your good legs. And {name}? Bring a white coat. I think you’re going to need it.']}]
]},
{id:'e6',title:'The Long Way Home',route:'featured-st-johns',tease:'Five gears. Every hour that was ever borrowed. And one old clock.',type:'A bit of everything, then all of it',gear:null,scenes:[
  ['warm',210,[45,66],{era:'now',label:'Warm up',say:[
    '4|o|You wore the coat. It suits you. You look like a dentist who solves crimes.',
    '26|o|Here’s the plan. We go back through every year, and give each one its hour. You ride hard, I let go of it.',
    '56|o|Each one I give back, I’ll be a bit less. Don’t make a fuss.',
    '80|o|And while you’re there, you’ve got stakes to plant and gears to drop. You’re the Surveyor now.',
    '110|o|It’s funny. All this time we were chasing someone who was only ever trying to show us the way.',
    '140|o|I’d like to say something wise. But I’m mostly springs.',
    '168|o|Last jump out. Make it a good one.']}],
  ['charge',45,84,{label:'Build the charge',say:['3|o|{w} watts. Old times’ sake.','32|o|On my word, {name}. For the last time.']}],
  ['jump',25,130,{label:'Jump!',jump:'river',say:['1|o|Go!']}],
  ['p1',120,100,{era:'river',label:'1884: give it back',bring:'dot',say:['4|d|Lizard! You came back! Nice coat!','18|o|{w} watts. This one’s hers. Three o’clock, eighteen eighty-four. Letting go.','56|d|You carried my mail when you didn’t have to. So here’s my Tuesday, for free. Ride on my wheel!|mail','56|d|You never did catch him, did you? Oh. Oh! It’s you! Well, that’s just embarrassing.|swamp','96|o|There. The landing clock just struck three. The captain’s having lunch.']}],
  ['q1',50,56,{label:'Catch your breath',say:['4|o|Look. Up the road. Somebody’s just landed. They look lost. They’re on a tiny-wheeled bike.','24|o|Tell them they’re early.']}],
  ['j2',20,125,{label:'Jump!',jump:'freeze',say:['1|o|On we go!']}],
  ['p2',120,103,{era:'freeze',label:'1895: give it back',fire:true,say:['4|i|You again. Grab a torch. You know the rows.','20|o|{w} watts. Three o’clock, eighteen ninety-five. It’s cold in this one. Letting go.','62|i|I budded forty trees off that one by the pump. You remember that, when you’re feeling useless.|grove','62|i|Senator says hello. He doesn’t, but I like to think it.|mule','96|o|Leave the gear on the pump. That’s right. Keep it warm for us.']}],
  ['q2',50,56,{label:'Catch your breath',say:['4|o|I can’t quite remember what color my cabinet was. Isn’t that odd? It was my whole outside.']}],
  ['j3',20,125,{label:'Jump!',jump:'boom',say:['1|o|Next!']}],
  ['p3',120,104,{era:'boom',label:'1925: give it back',say:['4|b|My favorite customer! How’s the lot?','16|o|Damp! {w} watts! Three o’clock, nineteen twenty-five! Letting go!','56|b|Tell you what, I’ll buy it back! Half price! That’s how you know it’s love!','92|o|That’s his hour back. He’s spending it napping. In a boat. On his own property.']}],
  ['q3',50,56,{label:'Catch your breath',say:['4|o|Did I ever tell you about the velvet seats?','18|o|I did? Good. You keep that one, then.']}],
  ['j4',20,125,{label:'Jump!',jump:'ice',say:['1|o|The long one! Go!']}],
  ['p4',120,105,{era:'ice',label:'The Ice Age: give it back',say:['4|o|{w} watts. There weren’t any clocks here. But there was an afternoon. Letting go.','40|o|Look. The little one’s grown.','58|o|And there’s your cat. Hello, cat. It’s remembering how fast you are.|cat','58|o|The old female knows you. She’s lifting her trunk. {name}, she’s waving.|herd','94|o|Write it on the stake. Water here. Thirty seconds. Then go. Good handwriting. I’d know it anywhere.'],sight:{kind:'herd'}}],
  ['q4',50,56,{label:'Catch your breath',say:['5|o|…','12|o|Sorry. Where were we? You’ll have to tell me your name again.','30|o|{name}. Of course. {name}. I like that one.']}],
  ['j5',20,125,{label:'Jump!',jump:'apollo',say:['1|o|One more!']}],
  ['p5',120,106,{era:'apollo',label:'1969: give it back',say:['4|q|There you are. I saved you the good chair.','16|o|Three o’clock. The sixteenth of July. They’re on their way to the Moon. {w} watts. Letting go.','60|q|I built him in a year, you know. I spent the rest of my life being glad I did.','94|q|Whatever you choose, thank you for taking him outside. He was always so stuck in the parlor.']}],
  ['q5',70,56,{era:'between',label:'Between hours',say:['4|o|It’s all here at once. Every road there ever was, going by. It’s rather beautiful.','26|o|There’s one hour left. It’s mine. It’s the one I’m using.','44|o|So here’s the last vote.']}],
  ['choose',45,null,{label:'The last choice',choice:{level:1.02,
    ask:'0|o|Ease off, and I give it back, and I go quiet. Or there’s the key. You could wind me yourself. By hand. By leg. It’ll be horrible.',
    hard:{title:'Wind him yourself',flag:'wound',say:'o|You’d do that? You enormous idiot. All right. All right! Wind!'},
    easy:{title:'Let him go',flag:'letgo',say:'o|Yes. I think so too. Ride with me a while, though. Nice and steady.'}}}],
  {fork:{hard:[
    ['w1',60,112,{label:'Wind',say:['2|q|{w} watts! It has to come from you, not from anybody’s afternoon!','36|o|I felt that! That’s a click! That was a click!']}],
    ['w2',40,60,{label:'Hold it',say:['4|q|Don’t let it slip. Breathe. Again in a moment.','22|o|It was mahogany. My cabinet. It was mahogany!']}],
    ['w3',60,115,{label:'Wind harder',say:['2|d|Come on, Lizard!','16|i|Low and steady, child!','32|b|Free of charge! First time in my life!','48|o|They’re all here! They’re all shouting!']}],
    ['w4',40,60,{label:'Nearly',say:['4|q|One more turn. The last one’s the hardest. It’s meant to be.','24|o|{name}. If this doesn’t work, it was the best year I ever ran.']}],
    ['w5',40,128,{label:'Everything!',film:'You wind Otis by leg',say:['1|o|Now! Everything! Now!','20|q|Go on! Go on! Go on!']}],
    ['w6',30,60,{label:'Tick',say:['6|o|Tick.','12|o|Tick! Ha! Tick! Take us home!']}]
  ],easy:[
    ['w1',60,78,{label:'Ride with Otis',say:['4|o|{w} watts. Just a nice pace. The sort you could do forever.','32|o|I’ve seen Rome, and the Moon rocket, and a chicken in a mailbag. This is the bit I’d keep.']}],
    ['w2',40,68,{label:'Ride with Otis',say:['6|d|So long, tin man. I’ll tell them you were taller.']}],
    ['w3',60,82,{label:'Ride with Otis',say:['4|i|Tell him the tree’s still there.','22|b|Tell him I’d have given him a fair price! I wouldn’t! But tell him!']}],
    ['w4',40,68,{label:'Ride with Otis',say:['6|q|Good night, my dear. You were never the prototype. You were the thing itself.']}],
    ['w5',40,86,{label:'Give back the last hour',film:'The last hour goes home',say:['4|o|Letting go now. Three o’clock. It’s a lovely one.','22|o|Keep pedaling, {name}. That’s how it works. You pedal…']}],
    ['w6',30,60,{label:'Home',say:['12|q|Go on home. I’ll walk with him from here.']}]
  ]}},
  ['cool',255,[58,40],{era:'now',jumpin:true,label:'Cool down',say:[
    '6|o|Three o’clock. Look! It’s three o’clock! There’s a whole hour just sitting there! What’ll we do with it?|wound',
    '30|o|I run on you now. Properly. Every time you ride, I’m wound for another day. You’re stuck with me.|wound',
    '60|o|I’ve got a mahogany screen. It’s not real mahogany. It’s a setting. I’m very pleased with it.|wound',
    '95|o|The Professor sent a card. It says: told you I’d find something better. It’s got your picture on it.|wound',
    '130|o|There are a lot of other years, you know. I’ve got a list.|wound',
    '165|o|But no rush. We’ve got time. Ha! We’ve got time.|wound',
    '30|q|He’s not gone, you know. Clockwork never is. It’s only waiting for someone to pick it up.|letgo',
    '64|q|Look at the time. Three o’clock. All over the world. Somebody’s having the best hour of their life, and it’s because of you two.|letgo',
    '104|q|There’s an orange tree at the end of this road. Somebody planted it in the wrong place, about a hundred and thirty years ago. Have one.|letgo',
    '150|q|And keep riding. You never know what’s listening.|letgo',
    '205|o|…nice pace.|letgo']}]
]}
]};
if(typeof module!=='undefined')module.exports={storyCast,storyEras,storySeason};
