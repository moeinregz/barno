USE [BarnoTest];
IF DB_NAME() <> N'BarnoTest' THROW 51000, 'Select BarnoTest only.', 1;
SELECT DB_NAME() AS DatabaseName,COUNT(*) AS TableCount FROM sys.tables WHERE schema_id=SCHEMA_ID('barno');
SELECT COUNT(*) AS AdminCount FROM [barno].[User] WHERE [role]='ADMIN';
SELECT TOP(10) [id],[invoiceNumber],[senderName] FROM [barno].[Invoice] ORDER BY id DESC;
SELECT TOP(10) a.id,a.name,a.balance,COALESCE(SUM(e.amount),0) AS NetEntries,
 a.balance-COALESCE(SUM(e.amount),0) AS Difference
 FROM [barno].[PettyCashAccount] a LEFT JOIN [barno].[PettyCashEntry] e ON a.id=e.accountId
 GROUP BY a.id,a.name,a.balance ORDER BY a.id DESC;
