import Gulp from "gulp";
import gulpZip from "gulp-zip";

function createRelease() {
	return Gulp.src([
		"module.json",
		"monsterblock.js",
		"monsterblock.css",
		"actor-sheet.html",
		"scripts/**",
		"templates/**",
		"lang/*",
		"input-expressions/handler.js"
	], { base: ".", allowEmpty: true })
		.pipe(gulpZip("module.zip"))
		.pipe(Gulp.dest("./"));
}

export { createRelease as zip };
export default createRelease;
