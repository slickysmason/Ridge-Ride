const text={type:'string'};
const numeric={type:'number'};
const optional=type=>({type:[type,'null']});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const functionTool=(name,description,fields={})=>({type:'function',name,description,strict:true,parameters:object(fields)});
const step=object({
  kind:{type:'string',enum:['warmup','steady','ramp','recovery','cooldown','free','repeat']},
  duration:numeric,start:optional('number'),end:optional('number'),cadence:optional('number'),
  repeat:optional('number'),rest:optional('number'),restPower:optional('number')
});
const workout={title:text,notes:text,steps:{type:'array',items:step}};
export const coachTools=[
  functionTool('get_athlete_profile','Read the athlete profile and custom coaching preferences'),
  functionTool('get_current_ftp','Read the current FTP in watts'),
  functionTool('get_ftp_history','Read the local dated FTP history'),
  functionTool('get_recent_rides','Read up to 12 recent rides with verified activity IDs',{limit:numeric}),
  functionTool('get_ride_details','Read metrics and feedback for one saved ride',{id:text}),
  functionTool('get_training_load','Read the last 7 and 42 days of stored trainer activity and available load metrics'),
  functionTool('get_activity_history','Read activity summaries for a date range with identifiers and data coverage',{from:optional('string'),to:optional('string')}),
  functionTool('get_performance_summary','Compare measured training periods using computed TSS, fitness, fatigue, form, zones, compliance and power records',{
    from:optional('string'),to:optional('string'),compareFrom:optional('string'),compareTo:optional('string')
  }),
  functionTool('get_calendar','Read upcoming training events. Dates are local YYYY-MM-DD.',{from:optional('string'),to:optional('string')}),
  functionTool('get_workout_library','List the Ridge Ride library of 100 structured workouts (permanent rr- IDs, category, minutes, difficulty 1–5, TSS, IF, purpose) and the rider’s own saved workouts. Filters are optional.',{
    category:{type:['string','null'],enum:['Recovery','Endurance','Tempo','Sweet Spot','Threshold','VO2 Max','Anaerobic','Fitness Test',null]},
    minMinutes:optional('number'),maxMinutes:optional('number')
  }),
  functionTool('get_recovery_status','Read the latest subjective athlete feedback'),
  functionTool('prescribe_power_buckets','Propose adaptive free-ride targets for a local date after considering workload, recovery, time and calendar. Rider approval is required. Null point values use the preset defaults.',{
    date:text,preset:{type:'string',enum:['recovery','endurance','tempo','sweetspot','threshold','vo2','sprint','mixed']},
    minutes:numeric,endurance:optional('number'),high:optional('number'),explosive:optional('number')
  }),
  functionTool('preview_workout','Display a recommended workout without saving it',workout),
  functionTool('create_workout','Create a workout in the library only when explicitly requested',workout),
  functionTool('update_workout','Propose changes to an existing workout; confirmation required',{id:text,...workout}),
  functionTool('schedule_workout','Schedule a library workout (rr- ID) or a saved rider workout on a specific local date; the rider approves',{id:text,date:text}),
  functionTool('reschedule_workout','Propose moving an existing calendar event; confirmation required',{id:text,date:text}),
  functionTool('remove_scheduled_workout','Propose removing an existing scheduled workout; confirmation required',{id:text}),
  functionTool('set_ftp','Propose changing FTP in watts; confirmation required',{watts:numeric}),
  functionTool('record_athlete_feedback','Record explicitly provided post-ride feedback for a saved ride',{
    id:text,rpe:optional('number'),legs:optional('number'),cardio:optional('number'),energy:optional('number'),
    difficulty:optional('number'),pain:optional('string'),cramping:{type:['boolean','null']},notes:text
  }),
  functionTool('update_coaching_memory','Propose saving a concise long-term coaching memory',{text})
];
