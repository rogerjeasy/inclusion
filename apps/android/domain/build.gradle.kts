// Pure JVM module: the Kotlin engine. No Android, Firebase, I/O or clocks.
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

kotlin { jvmToolchain(17) }

// The conformance runner reads the shared vectors and fixtures from outside this module; declare
// them as inputs so Gradle never reports a stale test run as up to date.
tasks.test {
    inputs.dir(rootProject.file("../../packages/conformance/vectors")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../packages/conformance/fixtures")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../packages/conformance/results")).withPathSensitivity(PathSensitivity.RELATIVE)
    // Daily Pulse: the triage vectors and the shipped triage program.
    inputs.dir(rootProject.file("../../packages/conformance/triage")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../../packages/conformance/records/triage-program-1.json")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../packages/conformance/hearth")).withPathSensitivity(PathSensitivity.RELATIVE)
    // The on-device audit of the judge.
    inputs.dir(rootProject.file("../../packages/conformance/audit")).withPathSensitivity(PathSensitivity.RELATIVE)
}

dependencies {
    implementation(libs.kotlinx.serialization.json)
    testImplementation(libs.kotlin.test)
}
