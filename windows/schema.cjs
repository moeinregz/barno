const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname, '../server/prisma');
const original = fs.readFileSync(path.join(base,'schema.prisma'),'utf8');
const schema = original.slice(original.indexOf('datasource db'))
 .replace('provider = "mysql"', 'provider = "sqlserver"')
 .replace(/@db\.(Long)?Text\b/g, '@db.NVarChar(Max)')
 .replace(/^(  (?:loads|lastResult) +)Json(\??)$/gm, "$1String$2 @db.NVarChar(Max)")
 .replaceAll("onDelete: Restrict","onDelete: NoAction")
 .replace(/@relation\(fields:[^)]+\)/g, rel => rel.includes("onUpdate:") ? rel : rel.slice(0,-1)+", onUpdate: NoAction)")
 .replace(/(model BaseCarrier \{[^}]*?person +BasePerson[^\n]*?onDelete: )SetNull/, "$1NoAction")
 .replace(/(model ParcelReminder \{[^}]*?user +User[^\n]*?onDelete: )Cascade/, "$1NoAction")
 // Match Prisma MySQL's default VARCHAR(191), including FK and indexed columns.
 .replace(/^([ \t]+\w+[ \t]+String\??)(?![\w?])([^\n]*)$/gm, (line,field,tail) =>
   tail.includes('@db.') || tail.trimStart().startsWith('[]') ? line : field+' @db.NVarChar(191)'+tail)
 .replaceAll('@db.VarChar(', '@db.NVarChar(');
fs.writeFileSync(path.join(base,'windows.prisma'), schema);
