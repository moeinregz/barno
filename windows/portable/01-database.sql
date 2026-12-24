USE [master];
SET NOCOUNT ON;
IF CONVERT(int,SERVERPROPERTY('ProductMajorVersion')) < 14
 THROW 51000, 'Use SQL Server 2017 or later for this lab.',1;
IF SERVERPROPERTY('IsIntegratedSecurityOnly') = 1
 THROW 51000, 'SQL login required. Use a separate test instance with mixed authentication.',1;
IF DB_ID(N'BarnoTest') IS NOT NULL OR SUSER_ID(N'BarnoLabApp') IS NOT NULL
 THROW 51000, 'Database or login already present. Stop and review. Do not drop anything.',1;
EXEC(N'CREATE DATABASE [BarnoTest] COLLATE Persian_100_CI_AS');
SELECT name, state_desc FROM sys.databases WHERE name=N'BarnoTest';
