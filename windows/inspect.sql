-- Run in SSMS with the existing company database selected. Metadata only.
SET NOCOUNT ON;
SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(60)) AS SqlVersion,
       d.compatibility_level AS CompatibilityLevel,
       d.collation_name AS DbCollation,
       d.is_read_only AS IsReadOnly,
       CASE WHEN SCHEMA_ID(N'barno') IS NULL THEN 0 ELSE 1 END AS HasBarnoSchema,
       HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'VIEW DEFINITION') AS CanSeeDefinitions,
       s.name AS SchemaName,t.name AS TableName,c.column_id AS Ordinal,
       c.name AS ColumnName, ty.name AS DataType,c.max_length AS ByteLength,
       c.precision AS NumPrecision,c.scale AS NumScale,c.is_nullable AS Nullable,
       c.is_identity AS IsIdentity,c.is_computed AS IsComputed,
       CASE WHEN c.default_object_id<>0 THEN 1 ELSE 0 END AS HasDefault,
       pk.key_ordinal AS PrimaryKeyOrder,ref.name AS ReferencesTable,rc.name AS ReferencesColumn,
       (SELECT COUNT(*) FROM sys.triggers tr WHERE tr.parent_id=t.object_id AND tr.is_disabled=0) AS EnabledTriggers
FROM sys.databases d
LEFT JOIN sys.tables t ON t.name IN
 (N'Factors',N'FactorsGir',N'FactorsInfo',N'FactorsPool',N'FactorsRiz',
  N'Kala',N'Moshtarian',N'Prices',N'cities',N'Barbary')
LEFT JOIN sys.schemas s ON s.schema_id=t.schema_id
LEFT JOIN sys.columns c ON c.object_id=t.object_id
LEFT JOIN sys.types ty ON ty.user_type_id=c.user_type_id
LEFT JOIN sys.indexes ix ON ix.object_id=t.object_id AND ix.is_primary_key=1
LEFT JOIN sys.index_columns pk ON pk.object_id=t.object_id AND pk.index_id=ix.index_id AND pk.column_id=c.column_id
LEFT JOIN sys.foreign_key_columns fk ON fk.parent_object_id=t.object_id AND fk.parent_column_id=c.column_id
LEFT JOIN sys.tables ref ON ref.object_id=fk.referenced_object_id
LEFT JOIN sys.columns rc ON rc.object_id=ref.object_id AND rc.column_id=fk.referenced_column_id
WHERE d.database_id=DB_ID()
ORDER BY s.name,t.name,c.column_id;
