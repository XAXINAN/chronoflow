FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /workspace
COPY pom.xml .
COPY src ./src
RUN mkdir -p /workspace/healthcheck && javac --release 21 -d /workspace/healthcheck src/main/healthcheck/HealthCheck.java
RUN mvn -B -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre
ENV SERVER_ADDRESS=0.0.0.0
WORKDIR /app
COPY --from=build /workspace/target/chronoflow-business-0.1.0-SNAPSHOT.jar app.jar
COPY --from=build /workspace/healthcheck /app/healthcheck
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
