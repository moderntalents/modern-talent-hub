-- Undoes 0037_video_streams.sql. Run by hand, only if needed, and only after the website is back on the earlier
-- release. The original videos are not touched. Copies at Bunny are NOT deleted by this: empty the video library
-- there first, because this table is the only record of which copy belongs to which video.
begin;
drop table video_streams;
commit;
