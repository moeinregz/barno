// وضعیت واقعی مرحله‌ها از روی اطلاعات ویژوال فاکس‌پرو (IsSend / IsReceived / IsTahvil) و شماره‌ی مرحله:
// اگر مرحله‌ی مرسوله جلوتر از یک گام باشد، آن گام هم انجام‌شده حساب می‌شود (تیک می‌خورد)،
// و تاریخ فقط وقتی نشان داده می‌شود که واقعاً ثبت شده باشد.
export function stepsOf(r) {
  const ret = Boolean(r?.isReturnLoad);
  const st = Number(r?.stage) || 0;
  const delivered = Boolean(r?.isTahvil) || st >= (ret ? 5 : 4);
  const arrived = Boolean(r?.arrivedAtDestination) || delivered || st >= (ret ? 4 : 3);
  const sent = Boolean(r?.isSend) || arrived || st >= (ret ? 3 : 2);
  return { sent, arrived, delivered };
}
